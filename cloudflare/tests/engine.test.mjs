import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, setup, reject, count, node } from './helpers.mjs';
import { saveConnection, getCredentials } from '../src/connections.mjs';
import { evolutionOrigin, evolutionQr, sendEvolution, evolutionGroups } from '../src/adapters/evolution.mjs';
import { normalizeMl } from '../src/adapters/mercadolivre.mjs';
import { addDestination, updateDestination, testDestination } from '../src/destinations.mjs';
import { createCampaign, activateCampaign } from '../src/campaigns.mjs';
import { persistOffers, runMlSearch, filterOffers } from '../src/offers.mjs';
import { queueJob } from '../src/publications.mjs';
import { dispatchJob } from '../src/dispatch.mjs';
import { runDiscovery } from '../src/scheduler.mjs';
import { getTemplate, saveTemplate, DEFAULT_TEMPLATE } from '../src/templates.mjs';
import { renderMessage, whatsappText } from '../src/template.mjs';
import { setAffiliateLink } from '../src/affiliate-links.mjs';
const EV={base_url:'https://evolution.example.test',instance:'ofertafiliado',api_key:'test-evolution-key',unofficial_risk_accepted:true};
const GROUP='120363123456789@g.us';
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
function evolution(c){
 c.env.EVOLUTION_ALLOWED_ORIGINS=EV.base_url;
 const fallback=c.deps.fetch, calls=[];
 c.deps.fetch=async(url,init)=>{
  if(!String(url).startsWith(EV.base_url))return fallback(url,init);
  calls.push({url,init});
  if(String(url).includes('connectionState'))return response({instance:{state:'open'}});
  if(String(url).includes('fetchAllGroups'))return response([{id:GROUP,subject:'Grupo autorizado'},{id:'bad',subject:'bad'}]);
  if(String(url).includes('/instance/connect'))return response({base64:'data:image/png;base64,aGVsbG8='});
  return response({key:{id:'evo-message-1'}});
 };
 return calls;
}
test('Evolution exige origem HTTPS permitida, opt-in e proprietário; nunca expõe chave',async()=>{
 const c=makeCtx();evolution(c);
 await reject(saveConnection(c.env,c.deps,c.oscar,'a','evolution',EV),'FORBIDDEN');
 await reject(saveConnection(c.env,c.deps,c.alice,'a','evolution',{...EV,unofficial_risk_accepted:false}),'INVALID_CREDENTIALS');
 assert.throws(()=>evolutionOrigin(c.env,'https://evil.example'),e=>e.code==='EVOLUTION_ORIGIN_NOT_ALLOWED');
 assert.throws(()=>evolutionOrigin(c.env,'http://evolution.example.test'),e=>e.code==='EVOLUTION_ORIGIN_NOT_ALLOWED');
 const r=await saveConnection(c.env,c.deps,c.alice,'a','evolution',EV);assert.equal(r.status,'verified');
 assert.ok(!JSON.stringify(r).includes(EV.api_key));
 assert.ok(!c.db.raw.prepare("SELECT encrypted_credentials FROM connections WHERE provider='evolution'").get().encrypted_credentials.includes(EV.api_key));
});
test('Evolution QR e grupos: respostas validadas e URLs sem redirecionamento',async()=>{
 const c=makeCtx(),calls=evolution(c);
 assert.equal((await evolutionQr(c.env,c.deps,EV)).state,'connecting');
 assert.deepEqual(await evolutionGroups(c.env,c.deps,EV),[{id:GROUP,title:'Grupo autorizado'}]);
 assert.ok(calls.every(x=>x.init.redirect==='manual' && x.init.headers.apikey===EV.api_key));
 c.deps.fetch=async()=>response({base64:'javascript:alert(1)'});
 await reject(evolutionQr(c.env,c.deps,EV),'PROVIDER_FAILURE');
});
test('WhatsApp: imagem, texto formatado, deduplicação, pausa e confirmação do provedor',async()=>{
 const c=makeCtx(),s=await setup(c);const calls=evolution(c);
 await saveConnection(c.env,c.deps,c.alice,'a','evolution',EV);
 await reject(addDestination(c.env,c.deps,c.alice,'a',{channel:'whatsapp',chat:GROUP}),'DESTINATION_CONSENT_REQUIRED');
 const d=await addDestination(c.env,c.deps,c.alice,'a',{channel:'whatsapp',chat:GROUP,authorized:true});
 await updateDestination(c.db,c.alice,'a',d.id,{enabled:true});
 const j=await queueJob(c.env,c.deps,{org:'a',campaignId:s.campaign.id,destinationId:d.id,offerId:s.offers[0].id,approved:true});
 assert.ok(!j.message_text.includes('<b>'));assert.ok(j.message_text.includes('*OFERTA'));
 assert.equal(await dispatchJob(c.env,c.deps,j.id),'sent');
 const sent=calls.filter(x=>String(x.url).includes('sendMedia'));assert.equal(sent.length,1);
 assert.equal(JSON.parse(sent[0].init.body).number,GROUP);
 assert.equal(await dispatchJob(c.env,c.deps,j.id),'skipped');
 await reject(queueJob(c.env,c.deps,{org:'a',campaignId:s.campaign.id,destinationId:d.id,offerId:s.offers[0].id}),'DUPLICATE');
 c.db.raw.exec("UPDATE organizations SET publishing_enabled=0 WHERE id='a'");
 await reject(testDestination(c.env,c.deps,c.alice,'a',d.id),'PUBLISHING_PAUSED');
});
test('Evolution entrega incerta não dispara fallback nem retry automático',async()=>{
 const c=makeCtx(),s=await setup(c);evolution(c);await saveConnection(c.env,c.deps,c.alice,'a','evolution',EV);
 const d=await addDestination(c.env,c.deps,c.alice,'a',{channel:'whatsapp',chat:GROUP,authorized:true});await updateDestination(c.db,c.alice,'a',d.id,{enabled:true});
 const j=await queueJob(c.env,c.deps,{org:'a',campaignId:s.campaign.id,destinationId:d.id,offerId:s.offers[0].id,approved:true});
 let calls=0;c.deps.fetch=async()=>{calls++;return response({},503);};
 assert.equal(await dispatchJob(c.env,c.deps,j.id),'failed');assert.equal(calls,1);
 assert.equal(c.db.raw.prepare('SELECT last_error FROM publication_jobs WHERE id=?').get(j.id).last_error,'UNKNOWN_DELIVERY');
 assert.equal(await dispatchJob(c.env,c.deps,j.id),'skipped');assert.equal(calls,1);
});
test('Evolution troca de credenciais desabilita somente destinos WhatsApp',async()=>{
 const c=makeCtx(),s=await setup(c);evolution(c);await saveConnection(c.env,c.deps,c.alice,'a','evolution',EV);
 const d=await addDestination(c.env,c.deps,c.alice,'a',{channel:'whatsapp',chat:GROUP,authorized:true});await updateDestination(c.db,c.alice,'a',d.id,{enabled:true});
 await saveConnection(c.env,c.deps,c.alice,'a','evolution',{...EV,api_key:'new-test-evolution-key'});
 assert.equal(c.db.raw.prepare('SELECT enabled FROM destinations WHERE id=?').get(d.id).enabled,0);
 assert.equal(c.db.raw.prepare('SELECT enabled FROM destinations WHERE id=?').get(s.destination.id).enabled,1);
});
test('Evolution 429 é reenviável, 200 sem identificador tem entrega incerta',async()=>{
 const c=makeCtx();evolution(c);c.deps.fetch=async()=>response({},429);
 await assert.rejects(sendEvolution(c.env,c.deps,EV,GROUP,'teste'),e=>e.code==='RATE_LIMITED' && e.info.retryable);
 c.deps.fetch=async()=>response({});await assert.rejects(sendEvolution(c.env,c.deps,EV,GROUP,'teste'),e=>e.code==='UNKNOWN_DELIVERY' && !e.info.retryable);
});
const mlItem={id:'MLB123456',title:'SSD 1 TB',price:90,original_price:100,currency_id:'BRL',permalink:'https://produto.mercadolivre.com.br/MLB-123456',secure_thumbnail:'https://http2.mlstatic.com/test.jpg'};
test('Mercado Livre normaliza dados reais sem inventar cupom, nota, comissão ou link',()=>{
 const o=normalizeMl(mlItem,'2026-11-20 00:00:00');assert.equal(o.discount_rate,10);assert.equal(o.affiliate_url,null);assert.equal(o.commission_rate,null);assert.equal(o.rating,null);assert.equal(o.coupon,undefined);
 assert.equal(normalizeMl({...mlItem,permalink:'https://evil.com'},'x'),null);
 assert.equal(normalizeMl({...mlItem,currency_id:'ARS'},'x'),null);
 assert.equal(normalizeMl({...mlItem,original_price:null},'x').discount_rate,null);
});
test('Mercado Livre persiste isolado da Shopee e exige link autorizado para publicar',async()=>{
 const c=makeCtx(),s=await setup(c);const [o]=await persistOffers(c.db,'a',[normalizeMl(mlItem,'2026-11-13 12:00:00')]);assert.equal(o.marketplace,'mercado_livre');
 await reject(queueJob(c.env,c.deps,{org:'a',campaignId:s.campaign.id,destinationId:s.destination.id,offerId:o.id}),'LINK_NOT_VERIFIED');
 await reject(setAffiliateLink(c.db,c.oscar,'a',o.id,{url:'https://meli.la/test',authorized:true}),'FORBIDDEN');
 await reject(setAffiliateLink(c.db,c.bob,'a',o.id,{url:'https://meli.la/test',authorized:true}),'NOT_FOUND');
 await reject(setAffiliateLink(c.db,c.alice,'a',o.id,{url:'https://evil.com',authorized:true}),'LINK_NOT_VERIFIED');
 await setAffiliateLink(c.db,c.alice,'a',o.id,{url:'https://meli.la/test',authorized:true});
 const [updated]=await persistOffers(c.db,'a',[normalizeMl({...mlItem,price:80},'2026-11-13 12:01:00')]);
 assert.equal(updated.affiliate_link_status,'user_authorized');assert.equal(updated.affiliate_url,'https://meli.la/test');assert.equal(updated.previous_price_amount,90);
});
test('Mercado Livre renova token por OAuth uma vez, persiste cifra e usa o token novo',async()=>{
 const c=makeCtx();const paths=[];let refreshed=false;
 c.deps.fetch=async(url,init)=>{paths.push(String(url));if(String(url).endsWith('/users/me'))return response({id:123});if(String(url).endsWith('/oauth/token')){refreshed=true;assert.match(init.body,/grant_type=refresh_token/);return response({access_token:'new-access-token',refresh_token:'new-refresh-token'});}if(!refreshed)return response({},401);assert.equal(init.headers.authorization,'Bearer new-access-token');return response({results:[mlItem],paging:{total:51}});};
 await saveConnection(c.env,c.deps,c.alice,'a','mercado_livre',{access_token:'old-access-token',refresh_token:'old-refresh-token',client_id:'123456',client_secret:'test-client-secret'});
 const result=await runMlSearch(c.env,c.deps,'a',{keyword:'SSD',page:2,limit:20});assert.equal(result.items.length,1);assert.ok(result.hasNextPage);assert.ok(paths.at(-1).includes('offset=20'));
 assert.equal((await getCredentials(c.env,'a','mercado_livre')).refresh_token,'new-refresh-token');
});
test('Mercado Livre 403 não usa cookies ou scraping como fallback',async()=>{
 const c=makeCtx();c.deps.fetch=async()=>response({id:1});await saveConnection(c.env,c.deps,c.alice,'a','mercado_livre',{access_token:'access-test-token'});
 let n=0;c.deps.fetch=async()=>{n++;return response({},403);};await reject(runMlSearch(c.env,c.deps,'a',{keyword:'SSD'}),'ML_ACCESS_DENIED');assert.equal(n,1);
});
test('Filtros excluem dados ausentes; intervalo de 15 minutos e limites validados',async()=>{
 assert.equal(filterOffers([{price_amount:10,discount_rate:null,commission_rate:null,rating:null}],{min_discount:1}).length,0);
 const c=makeCtx();const cam=await createCampaign(c.db,c.alice,'a',{name:'Teste',niche:'ssd',keywords:'ssd',marketplace:'shopee',interval_minutes:15,min_discount:20,min_commission:.1,min_rating:4.5});assert.equal(cam.min_commission,.1);
 await reject(createCampaign(c.db,c.alice,'a',{name:'Teste',niche:'ssd',keywords:'ssd',marketplace:'shopee',min_rating:6}),'INVALID_CAMPAIGN');
});
test('Cursor avança após ofertas esgotadas e persiste diagnóstico, sem duplicar',async()=>{
 const c=makeCtx(),s=await setup(c,{offers:1,activate:true});
 await queueJob(c.env,c.deps,{org:'a',campaignId:s.campaign.id,destinationId:s.destination.id,offerId:s.offers[0].id});
 const orig=c.deps.fetch;const pages=[];
 c.deps.fetch=async(url,init)=>{if(String(url).includes('shopee')){const q=JSON.parse(init.body).query;const page=Number(/page: (\d+)/.exec(q)[1]);pages.push(page);return response({data:{productOfferV2:{nodes:[node(page)],pageInfo:{hasNextPage:true}}}});}return orig(url,init);};
 assert.deepEqual(await runDiscovery(c.env,c.deps),['queued']);assert.deepEqual(pages,[1,2]);
 const cam=c.db.raw.prepare('SELECT search_page,last_run_status FROM campaigns WHERE id=?').get(s.campaign.id);assert.equal(cam.search_page,2);assert.equal(cam.last_run_status,'queued');assert.equal(count(c.db,'publication_jobs'),2);
});
test('Modelo persistente: isolamento, campos obrigatórios, preço/cupom ausentes omitidos e HTML escapado',async()=>{
 const c=makeCtx();assert.equal((await getTemplate(c.db,c.alice,'a')).custom,false);
 await reject(saveTemplate(c.db,c.viewer,'a',{body:DEFAULT_TEMPLATE}),'FORBIDDEN');
 await reject(saveTemplate(c.db,c.alice,'a',{body:'Sem preço ou link obrigatório'}),'INVALID_TEMPLATE');
 await saveTemplate(c.db,c.alice,'a',{body:DEFAULT_TEMPLATE});assert.equal((await getTemplate(c.db,c.alice,'a')).custom,true);assert.equal((await getTemplate(c.db,c.bob,'b')).custom,false);
 const text=renderMessage({title:'<script>SSD</script>',price_amount:90,affiliate_url:'https://s.shopee.com.br/a',fetched_at:'2026-11-13 12:00:00'},DEFAULT_TEMPLATE);
 assert.ok(!text.includes('De:'));assert.ok(!text.includes('Cupom:'));assert.ok(!text.includes('Desconto:'));assert.ok(text.includes('&lt;script&gt;'));assert.ok(text.includes('#publicidade'));assert.ok(!whatsappText(text).includes('<s>'));
 assert.ok(!text.includes('Consultado em'));assert.ok(!text.includes('preço e disponibilidade podem mudar'));
 const history={title:'SSD 1TB',price_amount:90,previous_price_amount:120,previous_price_observed_at:'2026-11-12 12:00:00',affiliate_url:'https://s.shopee.com.br/a',fetched_at:'2026-11-13 12:00:00'};
 const historical=renderMessage(history,DEFAULT_TEMPLATE);
 assert.match(historical,/De: <s>R\$ 120,00<\/s>/);
 assert.match(whatsappText(historical),/De: ~R\$ 120,00~/);
 assert.ok(!historical.includes('Consultado em'));
 assert.equal((historical.match(/#publicidade/g)||[]).length,1);
 const standard=renderMessage(history);
 assert.match(standard,/De \(monitorado\):<\/b> <s>R\$ 120,00<\/s>/);
 assert.ok(!standard.includes('Consultado em'));
});

test('Entrega incerta bloqueia nova criação duplicada e consome intervalo antes de outro produto',async()=>{
 const c=makeCtx(),s=await setup(c,{offers:2});
 const j=await queueJob(c.env,c.deps,{org:'a',campaignId:s.campaign.id,destinationId:s.destination.id,offerId:s.offers[0].id,approved:true});
 c.world.telegram.queue.push('network');assert.equal(await dispatchJob(c.env,c.deps,j.id),'failed');
 await reject(queueJob(c.env,c.deps,{org:'a',campaignId:s.campaign.id,destinationId:s.destination.id,offerId:s.offers[0].id}),'DUPLICATE');
 const other=await queueJob(c.env,c.deps,{org:'a',campaignId:s.campaign.id,destinationId:s.destination.id,offerId:s.offers[1].id,approved:true});
 assert.equal(await dispatchJob(c.env,c.deps,other.id),'deferred');assert.equal(c.world.telegram.sent.length,0);
});

test('Reverificação não marca nova credencial como verificada a partir de resposta antiga',async()=>{
 const c=makeCtx();await saveConnection(c.env,c.deps,c.alice,'a','telegram',{bot_token:c.world.telegram.token});
 const original=c.deps.fetch;c.deps.fetch=async(...args)=>{c.db.raw.exec("UPDATE connections SET encrypted_credentials='replacement-ciphertext',status='configured' WHERE organization_id='a' AND provider='telegram'");return original(...args);};
 const {verifyConnection}=await import('../src/connections.mjs');
 await reject(verifyConnection(c.env,c.deps,c.alice,'a','telegram'),'CONNECTION_CHANGED');
 assert.equal(c.db.raw.prepare("SELECT status FROM connections WHERE provider='telegram'").get().status,'configured');
});

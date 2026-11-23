import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, setup, reject, count, node } from './helpers.mjs';
import { saveConnection, getCredentials } from '../src/connections.mjs';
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
const mlItem={id:'MLB123456789',title:'SSD 1TB',price:90,original_price:100,currency_id:'BRL',permalink:'https://www.mercadolivre.com.br/ssd/p/MLB123456789',secure_thumbnail:'https://http2.mlstatic.com/D_123.jpg'};
const response=(body,status=200)=>({ok:status>=200&&status<300,status,async json(){return body;}});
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
test('Após enfileirar, reinicia a página para a próxima rodada sem duplicar',async()=>{
 const c=makeCtx(),s=await setup(c,{offers:1,activate:true});
 await queueJob(c.env,c.deps,{org:'a',campaignId:s.campaign.id,destinationId:s.destination.id,offerId:s.offers[0].id});
 const orig=c.deps.fetch;const pages=[];
 c.deps.fetch=async(url,init)=>{if(String(url).includes('shopee')){const q=JSON.parse(init.body).query;const page=Number(/page: (\d+)/.exec(q)[1]);pages.push(page);return response({data:{productOfferV2:{nodes:[node(page)],pageInfo:{hasNextPage:true}}}});}return orig(url,init);};
 assert.deepEqual(await runDiscovery(c.env,c.deps),['queued']);assert.deepEqual(pages,[1,2]);
 const cam=c.db.raw.prepare('SELECT search_page,keyword_cursor,last_run_status FROM campaigns WHERE id=?').get(s.campaign.id);assert.equal(cam.search_page,1);assert.equal(cam.keyword_cursor,0);assert.equal(cam.last_run_status,'queued');assert.equal(count(c.db,'publication_jobs'),2);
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
 assert.match(historical,/De: R\\$ 120,00/);
 assert.match(whatsappText(historical),/De: R\\$ 120,00/);
 assert.ok(!historical.includes('Consultado em'));
 assert.equal((historical.match(/#publicidade/g)||[]).length,1);
 const standard=renderMessage(history);
 assert.match(standard,/De: R\\$ 120,00/);
 assert.match(standard,/💥Por: R\\$ 90,00/);\n assert.match(standard,/📦 Compre aqui:/);\n assert.ok(!standard.includes('OFERTA IMPERDÍVEL'));\n assert.ok(!standard.includes('Desconto:'));\n const coupon=renderMessage({...history,coupon_code:'CUPOM10'});\n assert.match(coupon,/🎟️ Cupom: CUPOM10/);\n assert.equal((coupon.match(/📦 Compre aqui:/g)||[]).length,1);\n assert.ok(!standard.includes('Consultado em'));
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

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runScheduler, runDiscovery } from '../src/scheduler.mjs';
import { setPublishing } from '../src/org.mjs';
import { queueJob } from '../src/publications.mjs';
import { makeCtx, setup, count, node } from './helpers.mjs';

const jobs = (c) => c.db.raw.prepare('SELECT status,offer_id FROM publication_jobs ORDER BY rowid').all().map((r) => ({ ...r }));
test('descoberta: busca real, ranqueia e enfileira 1 oferta pendente de aprovação (padrão manual)', async () => {
  const c = makeCtx(), s = await setup(c, { offers: 3, activate: true });
  assert.deepEqual(await runDiscovery(c.env, c.deps), ['queued']);
  const j = jobs(c); assert.equal(j.length, 1); assert.equal(j[0].status, 'pending_approval');
  assert.equal(c.db.raw.prepare('SELECT external_id e FROM offers WHERE id=?').get(j[0].offer_id).e, '1'); // maior desconto
  assert.equal(c.world.telegram.sent.length, 0);
  assert.deepEqual(await runDiscovery(c.env, c.deps), []); // ainda não venceu o intervalo
  c.advance(61 * 60_000);
  assert.deepEqual(await runDiscovery(c.env, c.deps), ['queued']);
  assert.notEqual(jobs(c)[1].offer_id, j[0].offer_id); // deduplicação: próxima oferta
  void s;
});
test('campanha em modo menor preço enfileira o item elegível mais barato antes dos demais', async () => {
  const c=makeCtx(),s=await setup(c,{offers:3,activate:true,campaign:{ranking_mode:'lowest_price'}});
  c.world.shopee.nodes=[node(1,{priceMin:'80',priceDiscountRate:50}),node(2,{priceMin:'12',priceDiscountRate:5}),node(3,{priceMin:'30',priceDiscountRate:40})];
  assert.deepEqual(await runDiscovery(c.env,c.deps),['queued']);
  assert.equal(c.db.raw.prepare('SELECT o.external_id FROM publication_jobs j JOIN offers o ON o.id=j.offer_id').get().external_id,'2');
  void s;
});
test('auto-aprovação (opt-in do dono): scheduler envia sem intervenção, respeitando limites', async () => {
  const c = makeCtx(), s = await setup(c, { offers: 2, activate: true, campaign: { auto_approve: true } });
  const r = await runScheduler(c.env, c.deps);
  assert.deepEqual(r, { discovery: ['queued'], monitoring: [], dispatched: ['sent'] });
  assert.equal(c.world.telegram.sent.length, 1); void s;
});
test('kill switch e campanha pausada interrompem a descoberta', async () => {
  const c = makeCtx(), s = await setup(c, { activate: true });
  await setPublishing(c.db, c.alice, 'a', false);
  assert.deepEqual(await runDiscovery(c.env, c.deps), []); assert.equal(count(c.db, 'publication_jobs'), 0);
  await setPublishing(c.db, c.alice, 'a', true);
  c.db.raw.exec("UPDATE campaigns SET status='paused'");
  assert.deepEqual(await runDiscovery(c.env, c.deps), []); void s;
});
test('falha do provedor: audita, não enfileira e não martela a API (last_run_at já avançou)', async () => {
  const c = makeCtx(), s = await setup(c, { activate: true });
  c.world.shopee.status = 500;
  assert.deepEqual(await runDiscovery(c.env, c.deps), ['failed']);
  assert.equal(count(c.db, 'audit_events', "action LIKE 'campaign.discovery_failed%'"), 1);
  assert.deepEqual(await runDiscovery(c.env, c.deps), []); assert.equal(count(c.db, 'publication_jobs'), 0); void s;
});
test('filtros da campanha (preço, exclusões) e links não verificados são respeitados', async () => {
  const c = makeCtx(), s = await setup(c, { offers: 1, activate: true, campaign: { min_price: 100, exclude_keywords: 'usado' } });
  c.world.shopee.nodes = [node(1, { priceMin: '50' }), node(2, { priceMin: '150', productName: 'Panela usado' }), node(3, { priceMin: '150', offerLink: 'https://evil.com/x' }), node(4, { priceMin: '150' })];
  assert.deepEqual(await runDiscovery(c.env, c.deps), ['queued']);
  assert.equal(c.db.raw.prepare('SELECT o.external_id e FROM publication_jobs j JOIN offers o ON o.id=j.offer_id').get().e, '4'); void s;
});
test('sem candidatos e backlog cheio não geram jobs', async () => {
  const c = makeCtx(), s = await setup(c, { offers: 1, activate: true });
  c.world.shopee.nodes = []; assert.deepEqual(await runDiscovery(c.env, c.deps), ['no_candidates']);
  c.db.raw.exec("UPDATE campaigns SET last_run_at=NULL"); c.world.shopee.nodes = [node(1)];
  for (let i = 0; i < 10; i++) c.db.raw.prepare("INSERT INTO publication_jobs(id,organization_id,campaign_id,destination_id,offer_id,status,idempotency_key) VALUES(?,?,?,?,?,'pending_approval',?)").run(`p${i}`, 'a', s.campaign.id, s.destination.id, s.offers[0].id, `k${i}`);
  assert.deepEqual(await runDiscovery(c.env, c.deps), ['backlog_full']);
});
test('campanha busca cada etiqueta separadamente, mantém os termos no título e avança após enfileirar', async () => {
  const c=makeCtx(),s=await setup(c,{offers:1,activate:true,campaign:{keywords:'SSD, Teclado, Monitor',interval_minutes:15}});
  c.world.shopee.calls.length=0;
  c.world.shopee.nodes=[node(99,{productName:'SSD para notebook'})];
  assert.deepEqual(await runDiscovery(c.env,c.deps),['queued']);
  const query=JSON.parse(c.world.shopee.calls[0].body).query;
  assert.ok(query.includes('keyword: "SSD"'));
  assert.equal(c.db.raw.prepare('SELECT keyword_cursor FROM campaigns WHERE id=?').get(s.campaign.id).keyword_cursor,1);
  assert.equal(count(c.db,'publication_jobs'),1);
});
test('rodízio publica uma oferta por palavra-chave, percorre a lista e reinicia no início', async () => {
  const keywords=['SSD','Teclado','Monitor','HD','Placa de vídeo','Placa mãe','Processador'];
  const c=makeCtx(),s=await setup(c,{offers:1,activate:true,campaign:{keywords:keywords.join(', '),interval_minutes:15}});
  const originalFetch=c.deps.fetch, publishedTerms=[]; let offerId=100;
  c.deps.fetch=async(input,init={})=>{
    if(String(input).includes('open-api.affiliate.shopee.com.br')&&JSON.parse(init.body).query.includes('productOfferV2')){
      const query=JSON.parse(init.body).query;
      const keyword=query.match(/keyword: "([^"]+)"/)?.[1];
      publishedTerms.push(keyword);
      const id=++offerId;
      c.world.shopee.nodes=[node(id,{productName:`${keyword} produto ${id}`})];
    }
    return originalFetch(input,init);
  };
  for(let i=0;i<keywords.length*2;i++){
    assert.deepEqual(await runDiscovery(c.env,c.deps),['queued']);
    // Simula a drenagem da publicação antes do próximo intervalo.
    c.db.raw.prepare("UPDATE publication_jobs SET status='sent'").run();
    c.advance(15*60_000);
  }
  assert.deepEqual(publishedTerms,[...keywords,...keywords]);
  assert.equal(count(c.db,'publication_jobs'),keywords.length*2);
  assert.equal(c.db.raw.prepare('SELECT keyword_cursor FROM campaigns WHERE id=?').get(s.campaign.id).keyword_cursor,0);
  void s;
});
test('cursor da campanha avança entre etiquetas quando a busca não encontra candidato', async () => {
  const c=makeCtx(),s=await setup(c,{offers:1,activate:true,campaign:{keywords:'SSD, Teclado, Monitor',interval_minutes:15}});
  c.world.shopee.calls.length=0;
  c.world.shopee.nodes=[node(99,{productName:'Produto sem relação'})];
  assert.deepEqual(await runDiscovery(c.env,c.deps),['no_candidates']);
  const firstTerms=c.world.shopee.calls.map(call=>JSON.parse(call.body).query.match(/keyword: "([^"]+)"/)?.[1]);
  assert.deepEqual(firstTerms,['SSD','Teclado']);
  assert.deepEqual({...c.db.raw.prepare('SELECT keyword_cursor,search_page FROM campaigns WHERE id=?').get(s.campaign.id)},{keyword_cursor:2,search_page:1});
  c.advance(15*60_000); c.world.shopee.calls.length=0;
  assert.deepEqual(await runDiscovery(c.env,c.deps),['no_candidates']);
  const nextTerms=c.world.shopee.calls.map(call=>JSON.parse(call.body).query.match(/keyword: "([^"]+)"/)?.[1]);
  assert.deepEqual(nextTerms,['Monitor','SSD']);
  assert.equal(count(c.db,'publication_jobs'),0);
});
test('fila autoaprovada é drenada antes de coletar mais ofertas', async () => {
  const c=makeCtx(),s=await setup(c,{offers:2,activate:true,campaign:{auto_approve:true}});
  await queueJob(c.env,c.deps,{org:'a',campaignId:s.campaign.id,destinationId:s.destination.id,offerId:s.offers[0].id,approved:true});
  c.world.shopee.calls.length=0;
  const result=await runScheduler(c.env,c.deps);
  assert.deepEqual(result,{discovery:['backlog_full'],monitoring:[],dispatched:['sent']});
  assert.equal(c.world.shopee.calls.length,0);
  assert.equal(count(c.db,'publication_jobs'),1);
  assert.equal(c.world.telegram.sent.length,1);
});

test('erro 10000 apenas com sortType: scheduler repete mesma busca sem sort e publica uma oferta pertinente', async () => {
  const c = makeCtx(), s = await setup(c, { offers: 2, activate: true, campaign: { auto_approve: true } });
  const fetch = c.deps.fetch;
  c.world.shopee.calls.length = 0;
  c.deps.fetch = async (url, init) => {
    if (String(url).includes('open-api.affiliate.shopee.com.br') && JSON.parse(init.body).query.includes('sortType: 1')) {
      c.world.shopee.calls.push({ body: init.body });
      return new Response(JSON.stringify({ errors: [{ message: 'error [10000]: System Error', extensions: { code: 10000 } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return fetch(url, init);
  };
  const result = await runScheduler(c.env, c.deps);
  assert.deepEqual(result, { discovery: ['queued'], monitoring: [], dispatched: ['sent'] });
  assert.equal(c.world.shopee.calls.length, 3);
  const queries = c.world.shopee.calls.map((call) => JSON.parse(call.body).query);
  assert.ok(queries.slice(0, 2).every((q) => q.includes('sortType: 1')));
  assert.ok(!queries[2].includes('sortType: 1'));
  assert.ok(queries.every((q) => q.includes('keyword: "panela"')));
  assert.equal(count(c.db, 'publication_jobs'), 1);
  assert.equal(count(c.db, 'audit_events', "action='campaign.search_retry_without_sort'"), 1);
  void s;
});
test('erro 10000 persistente em página profunda registra falha e libera cursor para a próxima execução', async () => {
  const c=makeCtx(),s=await setup(c,{activate:true});
  c.db.raw.prepare('UPDATE campaigns SET search_page=30 WHERE id=?').run(s.campaign.id);
  c.world.shopee.errors=[{message:'error [10000]: System Error',extensions:{code:10000}}];
  assert.deepEqual(await runDiscovery(c.env,c.deps),['failed']);
  const row=c.db.raw.prepare('SELECT search_page,last_run_status,last_run_error FROM campaigns WHERE id=?').get(s.campaign.id);
  assert.deepEqual({...row},{search_page:1,last_run_status:'failed',last_run_error:'SHOPEE_SYSTEM_ERROR'});
  assert.equal(count(c.db,'audit_events',"action='campaign.search_cursor_reset_after_provider_error'"),1);
  assert.equal(count(c.db,'publication_jobs'),0);
  assert.deepEqual(await runDiscovery(c.env,c.deps),[]);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchOffers, filterOffers, rankOffers, listOffers, shortenShopeeOffer } from '../src/offers.mjs';
import { saveConnection } from '../src/connections.mjs';
import { makeCtx, count, reject, node, SHOPEE } from './helpers.mjs';

const ready = async (c) => { await saveConnection(c.env, c.deps, c.alice, 'a', 'shopee', { app_id: SHOPEE.appId, secret: SHOPEE.secret }); };

test('catálogo é opt-in, paginado e não aceita filtros silenciosamente ignorados', async () => {
  const c = makeCtx(); await ready(c); c.world.shopee.nodes = [node(1)];
  assert.equal(JSON.parse(c.world.shopee.calls[0].body).query.includes('keyword:'), false);
  const result = await searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'shopee', mode: 'catalog', page: 2, limit: 3 });
  assert.equal(result.items.length, 1);
  assert.equal(result.mode, 'catalog');
  const query = JSON.parse(c.world.shopee.calls.at(-1).body).query;
  assert.ok(!query.includes('keyword:'));
  assert.match(query, /page: 2, limit: 3/);
  await reject(searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'shopee', mode: 'catalog', keywords: 'panela' }), 'INVALID_QUERY');
  await reject(searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'shopee', mode: 'invalid', keywords: 'panela' }), 'INVALID_QUERY');
});
test('busca real persiste ofertas com origem/horário e faz upsert sem duplicar', async () => {
  const c = makeCtx(); await ready(c);
  c.world.shopee.nodes = [node(1), node(2, { priceDiscountRate: 40 })];
  const r = await searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'shopee', niche: 'casa', keywords: 'panela' });
  assert.equal(r.items.length, 2); assert.equal(r.items[0].external_id, '2'); // maior desconto primeiro
  assert.ok(r.items.every((o) => o.id && o.fetched_at === '2026-11-13 12:00:00' && o.source === 'api'));
  c.advance(3600_000); c.world.shopee.nodes = [node(1, { priceMin: '19.90' })];
  await searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'shopee', keywords: 'panela' });
  assert.equal(count(c.db, 'offers'), 2);
  assert.equal(c.db.raw.prepare("SELECT price_amount p, fetched_at f FROM offers WHERE external_id='1'").get().p, 19.9);
  assert.equal((await listOffers(c.db, c.viewer, 'a')).length, 2);
  const lower = (await listOffers(c.db, c.viewer, 'a')).find((x) => x.external_id === '1');
  assert.equal(lower.previous_price_amount, 29.9);
  assert.equal(lower.previous_price_observed_at, '2026-11-13 12:00:00');
  assert.equal(count(c.db, 'offer_price_observations'), 3);
});
test('busca manual permite priorizar menor preço e aplica os filtros de preço', async () => {
  const c=makeCtx(); await ready(c);
  c.world.shopee.nodes=[node(1,{priceMin:'55',priceDiscountRate:60}),node(2,{priceMin:'12',priceDiscountRate:5}),node(3,{priceMin:'90',priceDiscountRate:40})];
  const result=await searchOffers(c.env,c.deps,c.alice,'a',{marketplace:'shopee',keywords:'panela',ranking_mode:'lowest_price',min_price:10,max_price:60});
  assert.deepEqual(result.items.map(o=>o.external_id),['2','1']);
  await reject(searchOffers(c.env,c.deps,c.alice,'a',{marketplace:'shopee',keywords:'panela',ranking_mode:'invalid'}),'INVALID_QUERY');
});
test('link curto Shopee usa URL do produto persistida, atualiza link autorizado e respeita organização/papel', async () => {
  const c = makeCtx(); await ready(c); c.world.shopee.nodes = [node(1)];
  const [offer] = (await searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'shopee', keywords: 'panela' })).items;
  const result = await shortenShopeeOffer(c.env, c.deps, c.alice, 'a', offer.id);
  assert.equal(result.affiliate_url, c.world.shopee.shortLink);
  assert.equal((await listOffers(c.db, c.viewer, 'a'))[0].affiliate_url, c.world.shopee.shortLink);
  const body = JSON.parse(c.world.shopee.calls.at(-1).body).query;
  assert.ok(body.includes(offer.product_url));
  await reject(shortenShopeeOffer(c.env, c.deps, c.viewer, 'a', offer.id), 'FORBIDDEN');
  await reject(shortenShopeeOffer(c.env, c.deps, c.bob, 'b', offer.id), 'NOT_FOUND');
});
test('ofertas ficam isoladas por organização', async () => {
  const c = makeCtx(); await ready(c); c.world.shopee.nodes = [node(1)];
  await searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'shopee', keywords: 'panela' });
  assert.deepEqual(await listOffers(c.db, c.bob, 'b'), []);
  await reject(listOffers(c.db, c.bob, 'a'), 'NOT_FOUND');
});
test('Mercado Livre exige conexão configurada; entradas inválidas e papel viewer são recusados', async () => {
  const c = makeCtx(); await ready(c);
  await reject(searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'mercado_livre', keywords: 'tv' }), 'NOT_CONFIGURED');
  for (const bad of [{}, { marketplace: 'shopee' }, { marketplace: 'shopee', keywords: 'ab', limit: 99 }, { marketplace: 'shopee', keywords: 'ab', page: 0 }]) await reject(searchOffers(c.env, c.deps, c.alice, 'a', bad), 'INVALID_QUERY');
  await reject(searchOffers(c.env, c.deps, c.viewer, 'a', { marketplace: 'shopee', keywords: 'tv' }), 'FORBIDDEN');
});
test('sem conexão: NOT_CONFIGURED; credencial recusada marca a conexão com erro', async () => {
  const c = makeCtx();
  await reject(searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'shopee', keywords: 'tv' }), 'NOT_CONFIGURED');
  await ready(c); c.world.shopee.status = 401;
  await reject(searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'shopee', keywords: 'tv' }), 'PROVIDER_UNAUTHORIZED');
  assert.equal(c.db.raw.prepare("SELECT status s FROM connections WHERE provider='shopee'").get().s, 'error');
});
test('filtros determinísticos: preço, exclusões sem acento/caixa; ranking estável', () => {
  const items = [{ title: 'Panela Antiaderente', price_amount: 50, external_id: 'a' }, { title: 'Panela USADA', price_amount: 20, external_id: 'b' }, { title: 'Panela Inox', price_amount: 500, external_id: 'c' }];
  assert.deepEqual(filterOffers(items, { min_price: 30, max_price: 100 }).map((i) => i.external_id), ['a']);
  assert.deepEqual(filterOffers(items, { exclude_keywords: 'usáda, refil' }).map((i) => i.external_id), ['a', 'c']);
  assert.deepEqual(rankOffers([{ external_id: 'x', price_amount: 9, discount_rate: 10 }, { external_id: 'y', price_amount: 8, discount_rate: 10, rating: 5 }, { external_id: 'z', price_amount: 1 }]).map((i) => i.external_id), ['y', 'x', 'z']);
  const candidates = [{ external_id: 'a', price_amount: 25, discount_rate: 40 }, { external_id: 'b', price_amount: 10, discount_rate: 0 }, { external_id: 'c', price_amount: 20, discount_rate: 30 }];
  assert.deepEqual(rankOffers(candidates,'lowest_price').map((i)=>i.external_id),['b','c','a']);
  assert.deepEqual(rankOffers([{external_id:'a',price_amount:80,discount_rate:0},{external_id:'b',price_amount:75,discount_rate:10,previous_price_amount:100}], 'best_deal').map((i)=>i.external_id),['b','a']);
});


test('histórico só usa preço mínimo realmente observado; preço máximo e percentual não viram preço antigo', async () => {
  const c = makeCtx(); await ready(c);
  c.world.shopee.nodes = [node(1, { priceMin: '149.90', priceMax: '999.90', priceDiscountRate: 50 })];
  let first = await searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'shopee', keywords: 'ssd' });
  assert.equal(first.items[0].previous_price_amount, null);
  assert.equal(count(c.db, 'offer_price_observations'), 1);

  c.advance(60 * 60_000);
  c.world.shopee.nodes = [node(1, { priceMin: '119.90', priceMax: '799.90', priceDiscountRate: 20 })];
  const second = await searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'shopee', keywords: 'ssd' });
  assert.equal(second.items[0].price_amount, 119.9);
  assert.equal(second.items[0].previous_price_amount, 149.9);

  c.advance(60 * 60_000);
  await searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'shopee', keywords: 'ssd' });
  assert.equal(count(c.db, 'offer_price_observations'), 2, 'buscas sem mudança de preço não criam observações duplicadas');
  const repeat = (await listOffers(c.db, c.viewer, 'a'))[0];
  assert.equal(repeat.previous_price_amount, 149.9, 'a queda verificada continua visível após repetição');

  c.advance(60 * 60_000);
  c.world.shopee.nodes = [node(1, { priceMin: '189.90' })];
  const rise = await searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'shopee', keywords: 'ssd' });
  assert.equal(rise.items[0].previous_price_amount, null, 'aumento não mostra um De falsamente superior');
});

test('histórico de preços mantém isolamento por organização', async () => {
  const c = makeCtx(); await ready(c);
  c.world.shopee.nodes = [node(1, { priceMin: '80.00' })];
  await searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'shopee', keywords: 'ssd' });
  assert.equal(count(c.db, 'offer_price_observations'), 1);
  assert.deepEqual(await listOffers(c.db, c.bob, 'b'), []);
});


import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOfferRelevant, isOfferStrictlyRelevant, offerRelevance, relevantTerms } from '../src/relevance.mjs';
import { searchOffers } from '../src/offers.mjs';
import { saveConnection } from '../src/connections.mjs';
import { makeCtx, node, SHOPEE, reject, count } from './helpers.mjs';

test('relevância: peça de computador inclui SSD/memória e exclui NFC, régua e chave de fenda', () => {
  const query = 'Peça de computador';
  assert.deepEqual(relevantTerms(query), ['computador']);
  for (const title of ['SSD SATA 3 DarkPlayer Pro Gamer 1TB', 'Memória RAM DDR4 16GB', 'Placa de vídeo RTX 4060', 'Kit Teclado Mouse PC'])
    assert.ok(isOfferRelevant(title, query), title);
  for (const title of ['50 Etiquetas NFC 215', 'Kit 24 Chaves de Fenda Magnéticas', 'Filtro de Linha Régua 6 Tomadas', 'Frigideira Antiaderente'])
    assert.equal(isOfferRelevant(title, query), false, title);
  assert.ok(offerRelevance('SSD SATA 3', 'peça computador') > 0);
  assert.equal(isOfferStrictlyRelevant('SSD 1TB gamer', 'SSD, 1TB'), true);
  assert.equal(isOfferStrictlyRelevant('SSD gamer', 'SSD, 1TB'), false);
  assert.equal(isOfferStrictlyRelevant('SSD gamer', 'computador'), false);
  assert.equal(isOfferStrictlyRelevant('Kit SSD 1TB', 'kit, SSD'), true);
  assert.equal(isOfferStrictlyRelevant('SSD 1TB', 'kit, SSD'), false);
  assert.equal(isOfferRelevant('Etiqueta NFC', 'SSD'), false);
  assert.equal(isOfferRelevant('Panela Inox', 'panela'), true);
  assert.equal(isOfferRelevant('Panela Inox', 'CoZinhA'), true);
});

test('busca real filtra títulos; nicho não é concatenado a palavra-chave e próxima usa página remota 1', async () => {
  const c = makeCtx();
  await saveConnection(c.env, c.deps, c.alice, 'a', 'shopee', { app_id: SHOPEE.appId, secret: SHOPEE.secret });
  c.world.shopee.calls.length = 0;
  c.world.shopee.nodes = Array.from({ length: 40 }, (_, i) =>
    node(i + 1, { productName: i < 26 ? 'SSD 1TB Gamer '+i : 'Etiqueta NFC '+i }));
  const body = { marketplace: 'shopee', niche: 'Eletrônicos', keywords: 'SSD 1TB', limit: 20 };
  const page1 = await searchOffers(c.env, c.deps, c.alice, 'a', { ...body, page: 1 });
  const page2 = await searchOffers(c.env, c.deps, c.alice, 'a', { ...body, page: 2 });
  assert.equal(page1.items.length, 20);
  assert.equal(page2.items.length, 6);
  assert.equal(page1.hasNextPage, true);
  assert.equal(page2.hasNextPage, false);
  assert.equal(count(c.db, 'offers'), 26, 'não persistir produtos de outras categorias');
  const first = new Set(page1.items.map(x => x.external_id));
  assert.ok(page2.items.every(x => !first.has(x.external_id)));
  const calls = c.world.shopee.calls.map(x => JSON.parse(x.body).query);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(q => /keyword: "SSD 1TB"/.test(q)));
  assert.ok(calls.every(q => /sortType: 1, page: 1, limit: 40/.test(q)));
  assert.ok(calls.every(q => !q.includes('Eletrônicos')), 'categoria não deve diluir consulta específica');
});

test('erro 10000 continua explícito: não troca por catálogo quando a Shopee falha', async () => {
  const c = makeCtx();
  await saveConnection(c.env, c.deps, c.alice, 'a', 'shopee', { app_id: SHOPEE.appId, secret: SHOPEE.secret });
  c.world.shopee.errors = [{ message: 'error [10000]: System Error', extensions: { code: 10000 } }];
  c.world.shopee.calls.length = 0;
  await reject(searchOffers(c.env, c.deps, c.alice, 'a',
    { marketplace: 'shopee', niche: 'Eletrônicos', keywords: 'SSD 1TB', page: 2 }), 'SHOPEE_SYSTEM_ERROR');
  assert.equal(c.world.shopee.calls.length, 2, 'no máximo um retry');
  const queries = c.world.shopee.calls.map(x => JSON.parse(x.body).query);
  assert.ok(queries.every(q => q.includes('keyword: "SSD 1TB"')));
  assert.ok(queries.every(q => q.includes('page: 1')), 'próxima página da interface não exige page 2 da API');
});

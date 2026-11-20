import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchShopee, normalizeNode, generateShopeeShortLink } from '../src/adapters/shopee.mjs';
import { classify, canPost, verifyDestination } from '../src/adapters/telegram.mjs';
import { makeWorld, makeFetch, node, TOKEN, SHOPEE, reject } from './helpers.mjs';

const mk = () => { const world = makeWorld(); return { world, env: {}, deps: { fetch: makeFetch(world), now: () => new Date('2026-11-13T12:00:00Z') } }; };
const sha = async (s) => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).toString('hex');

test('Shopee: assinatura SHA256(appId+timestamp+corpo+segredo) e cabeçalho conforme o contrato', async () => {
  const { world, env, deps } = mk(); world.shopee.nodes = [node(1)];
  await searchShopee({ env, deps, appId: SHOPEE.appId, secret: SHOPEE.secret, keyword: 'panela', limit: 5 });
  const c = world.shopee.calls[0], m = /^SHA256 Credential=(\S+), Timestamp=(\d+), Signature=([a-f0-9]{64})$/.exec(c.headers.authorization);
  assert.ok(m); assert.equal(m[1], SHOPEE.appId);
  assert.equal(m[3], await sha(`${m[1]}${m[2]}${c.body}${SHOPEE.secret}`));
  assert.ok(!c.body.includes(SHOPEE.secret));
});
test('Shopee: gera link curto oficial, assina a mutação e rejeita URL ou resposta fora da allowlist', async () => {
  const { world, env, deps } = mk();
  const url = await generateShopeeShortLink({ env, deps, appId: SHOPEE.appId, secret: SHOPEE.secret,
    originUrl: 'https://shopee.com.br/product/1/22', subIds: ['whatsapp', 'ofertas'] });
  assert.equal(url, world.shopee.shortLink);
  const request = world.shopee.calls[0], query = JSON.parse(request.body).query;
  assert.match(query, /generateShortLink/);
  assert.ok(query.includes(`originUrl: ${JSON.stringify('https://shopee.com.br/product/1/22')}`));
  assert.match(query, /subIds: \["whatsapp", "ofertas"\]/);
  assert.equal(request.headers.authorization.startsWith('SHA256 Credential='), true);
  await reject(generateShopeeShortLink({ env, deps, appId: SHOPEE.appId, secret: SHOPEE.secret, originUrl: 'https://evil.example/a' }), 'INVALID_QUERY');
  world.shopee.shortLink = 'https://evil.example/track';
  await reject(generateShopeeShortLink({ env, deps, appId: SHOPEE.appId, secret: SHOPEE.secret, originUrl: 'https://shopee.com.br/p/1' }), 'PROVIDER_FAILURE');
});
test('Shopee: normaliza sem inventar dados; descarta links fora da allowlist e itens sem preço', async () => {
  const { world, env, deps } = mk();
  world.shopee.nodes = [node(1), node(2, { offerLink: 'http://s.shopee.com.br/x' }), node(3, { offerLink: 'https://evil.com/x' }), node(4, { priceMin: null }), node(5, { imageUrl: 'https://evil.com/i.png' }), { itemId: null }];
  const r = await searchShopee({ env, deps, appId: 'a1b', secret: 'segredo123', keyword: 'x1' });
  assert.equal(r.items.length, 4); assert.equal(r.skipped, 2);
  const by = Object.fromEntries(r.items.map((i) => [i.external_id, i]));
  assert.equal(by[1].affiliate_link_status, 'source_provided'); assert.equal(by[1].currency, 'BRL'); assert.equal(by[1].price_amount, 29.9);
  assert.equal(by[2].affiliate_link_status, 'unverified'); assert.equal(by[2].affiliate_url, null);
  assert.equal(by[3].affiliate_url, null); assert.equal(by[5].image_url, null);
  assert.equal(normalizeNode({ itemId: 9, productName: 'x', priceMin: 'abc' }, 't'), null);
});
test('Shopee: erros mapeados (429, 401, 5xx, GraphQL errors, rede) sem vazar credenciais', async () => {
  const { world, env, deps } = mk(); const go = () => searchShopee({ env, deps, appId: 'a1b', secret: 'segredo123', keyword: 'xx' });
  world.shopee.status = 429; await reject(go(), 'RATE_LIMITED');
  world.shopee.status = 401; await reject(go(), 'PROVIDER_UNAUTHORIZED');
  world.shopee.status = 500; await reject(go(), 'PROVIDER_FAILURE');
  world.shopee.status = 200; world.shopee.errors = [{ message: 'segredo123 inválido', extensions: { code: 10020 } }];
  await assert.rejects(go(), (e) => e.code === 'PROVIDER_UNAUTHORIZED' && !JSON.stringify(e.extra).includes('segredo123'));
  await reject(searchShopee({ env, deps: { ...deps, fetch: async () => { throw new TypeError('rede'); } }, appId: 'a1b', secret: 'segredo123', keyword: 'xx' }), 'PROVIDER_FAILURE');
  await reject(searchShopee({ env, deps, appId: 'a1b', secret: 'segredo123', keyword: ' ' }), 'INVALID_QUERY');
});
test('Shopee: palavra-chave com aspas/controle não quebra a consulta GraphQL', async () => {
  const { world, env, deps } = mk(); world.shopee.nodes = [];
  await searchShopee({ env, deps, appId: 'a1b', secret: 'segredo123', keyword: 'tv "4k"\n{ injetado }' });
  const q = JSON.parse(world.shopee.calls[0].body).query;
  assert.ok(q.includes('keyword: "tv \\"4k\\" { injetado }"'));
});

test('Shopee: catálogo omite keyword sem alterar buscas solicitadas', async () => {
  const { world, env, deps } = mk();
  await searchShopee({ env, deps, appId: 'test-app', secret: 'test-secret', keyword: null, page: 2, limit: 2 });
  const query = JSON.parse(world.shopee.calls[0].body).query;
  assert.ok(!query.includes('keyword:'));
  assert.match(query, /page: 2, limit: 2/);
  await reject(searchShopee({ env, deps, appId: 'test-app', secret: 'test-secret', keyword: '' }), 'INVALID_QUERY');
});

test('Shopee: erro real 10000 é explícito e não vira catálogo ou lista vazia', async () => {
  const { env, deps } = mk();
  let calls = 0;
  const go = () => searchShopee({ env, deps: { ...deps, fetch: async () => {
    calls++;
    return Response.json({ errors: [{ message: 'error [10000]: System Error', path: ['productOfferV2'], extensions: { code: 10000 } }] });
  } }, appId: 'test-app', secret: 'test-secret', keyword: 'panela' });
  await assert.rejects(go(), (e) => e.code === 'SHOPEE_SYSTEM_ERROR' && e.extra.provider_code === '10000');
  assert.equal(calls, 2);
});

test('Shopee: erro 10000 transitório recupera a busca original uma vez', async () => {
  const { env, deps } = mk();
  let calls = 0;
  const result = await searchShopee({ env, deps: { ...deps, fetch: async (_url, init) => {
    calls++;
    assert.match(JSON.parse(init.body).query, /keyword: "panela"/);
    return calls === 1
      ? Response.json({ errors: [{ extensions: { code: 10000 } }] })
      : Response.json({ data: { productOfferV2: { nodes: [node(1)], pageInfo: { hasNextPage: false } } } });
  } }, appId: 'test-app', secret: 'test-secret', keyword: 'panela' });
  assert.equal(calls, 2);
  assert.equal(result.items.length, 1);
});

test('Shopee: rejeita resposta incompatível e trata HTTP antes de JSON', async () => {
  const { env, deps } = mk();
  const go = (fetch) => searchShopee({ env, deps: { ...deps, fetch }, appId: 'test-app', secret: 'test-secret', keyword: 'panela' });
  for (const payload of [null, {}, { data: { productOfferV2: null } }]) {
    await reject(go(async () => Response.json(payload)), 'PROVIDER_FAILURE');
  }
  await reject(go(async () => new Response('Unauthorized', { status: 401 })), 'PROVIDER_UNAUTHORIZED');
  await reject(go(async () => new Response('Too many requests', { status: 429 })), 'RATE_LIMITED');
  await reject(go(async () => Response.json({ errors: [{ extensions: { code: 10020 } }] })), 'PROVIDER_UNAUTHORIZED');
});

test('Shopee: reconhece erros GraphQL em HTTP 400 e código seguro vindo da mensagem', async () => {
  const { env, deps } = mk();
  const go = (payload) => searchShopee({
    env, deps: { ...deps, fetch: async () => Response.json(payload, { status: 400 }) },
    appId: 'test-app', secret: 'test-secret', keyword: null,
  });
  await assert.rejects(go({ errors: [{ message: 'error [10020]: test-secret inválido' }] }),
    (e) => e.code === 'PROVIDER_UNAUTHORIZED' && !JSON.stringify(e).includes('test-secret'));
  await assert.rejects(go({ errors: [{ message: 'error [10000]: System Error' }] }),
    (e) => e.code === 'SHOPEE_SYSTEM_ERROR' && e.extra.provider_code === '10000');
  await reject(go({ error: 'test-secret' }), 'PROVIDER_FAILURE');
});

test('Shopee: redirecionamentos não seguem com cabeçalho de autorização', async () => {
  const { env, deps } = mk();
  let calls = 0;
  await reject(searchShopee({ env, deps: { ...deps, fetch: async (_url, init) => {
    calls++;
    assert.equal(init.redirect, 'manual');
    return new Response(null, { status: 302, headers: { location: 'https://untrusted.example' } });
  } }, appId: 'test-app', secret: 'test-secret', keyword: 'panela' }), 'PROVIDER_FAILURE');
  assert.equal(calls, 1);
});
test('Telegram: classificação de erros distingue entrega certa de incerta', () => {
  assert.deepEqual(classify(429, { parameters: { retry_after: 7 } }), { code: 'RATE_LIMITED', retryable: true, definite: true, retryAfter: 7 });
  assert.equal(classify(401, {}).code, 'UNAUTHORIZED');
  assert.equal(classify(403, {}).code, 'DESTINATION_REJECTED');
  assert.equal(classify(400, { description: 'Bad Request: chat not found' }).code, 'DESTINATION_REJECTED');
  assert.equal(classify(400, { description: 'Bad Request: failed to get HTTP URL content' }).code, 'BAD_IMAGE');
  assert.equal(classify(500, {}).definite, false); assert.equal(classify(500, {}).code, 'UNKNOWN_DELIVERY');
});
test('Telegram: regras de permissão para publicar', () => {
  assert.equal(canPost('channel', { status: 'administrator', can_post_messages: true }), true);
  assert.equal(canPost('channel', { status: 'administrator', can_post_messages: false }), false);
  assert.equal(canPost('channel', { status: 'member' }), false);
  assert.equal(canPost('supergroup', { status: 'member' }), true);
  assert.equal(canPost('supergroup', { status: 'restricted', can_send_messages: false }), false);
  assert.equal(canPost('channel', { status: 'left' }), false);
});
test('Telegram: verifyDestination exige tipo suportado e permissão; token não aparece em erros', async () => {
  const { world, env, deps } = mk();
  const ok = await verifyDestination(env, deps, TOKEN, '@canalofertas');
  assert.deepEqual(ok, { chatId: '-1001234567890', title: 'Canal Ofertas', type: 'channel' });
  world.telegram.chats['@priv'] = { id: 5, type: 'private', title: 'x', member: { status: 'member' } };
  await reject(verifyDestination(env, deps, TOKEN, '@priv'), 'DESTINATION_TYPE_UNSUPPORTED');
  world.telegram.chats['@canalofertas'].member = { status: 'administrator', can_post_messages: false };
  await reject(verifyDestination(env, deps, TOKEN, '@canalofertas'), 'DESTINATION_NO_PERMISSION');
  await assert.rejects(verifyDestination(env, deps, '1:' + 'B'.repeat(35), '@canalofertas'), (e) => e.code === 'UNAUTHORIZED' && !String(e.stack).includes('BBBB'));
});

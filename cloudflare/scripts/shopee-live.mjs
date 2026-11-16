// Smoke test opt-in: API Shopee real + aplicação local + SQLite em memória.
// Credenciais entram por stdin JSON; nunca são gravadas, nem enviadas ao Telegram.
import assert from 'node:assert/strict';
import { createHandler } from '../src/index.mjs';
import { makeCtx } from '../tests/helpers.mjs';

if (!process.argv.includes('--confirm-live')) {
  console.error('Teste real desabilitado. Use --confirm-live e forneça credenciais por stdin JSON.');
  process.exit(2);
}
let input = '';
for await (const chunk of process.stdin) {
  input += chunk;
  if (Buffer.byteLength(input) > 8192) throw new Error('INPUT_TOO_LARGE');
}
const credentials = JSON.parse(input);
input = '';
if (typeof credentials.app_id !== 'string' || typeof credentials.secret !== 'string') throw new Error('INVALID_INPUT');
const c = makeCtx();
const evidence = {
  tested_at: new Date().toISOString(),
  scope: 'Aplicação local com Shopee real; sem deploy ou publicação',
  endpoint: 'https://open-api.affiliate.shopee.com.br/graphql',
  requests: [],
  checks: [],
};
const deps = {
  now: () => new Date(),
  fetch: async (url, init) => {
    assert.equal(String(url), evidence.endpoint, 'Somente a API Shopee pode receber requisições');
    const start = Date.now();
    const res = await fetch(url, { ...init, redirect: 'manual' });
    evidence.requests.push({ http_status: res.status, latency_ms: Date.now() - start });
    return res;
  },
};
const env = { ...c.env, ENVIRONMENT: 'development', DEV_AUTH_EMAIL: 'alice@example.test' };
const handler = createHandler(deps);
async function call(method, path, body) {
  const res = await handler.fetch(new Request(`http://localhost:8787${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-requested-with': 'ofertafiliado', origin: 'http://localhost:8787' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }), env);
  const data = await res.json();
  assert.ok(!JSON.stringify(data).includes(credentials.secret), 'Segredo não pode voltar na resposta');
  return { status: res.status, data };
}
try {
  const connection = await call('PUT', '/v1/orgs/a/connections/shopee', credentials);
  assert.equal(connection.status, 200);
  assert.equal(connection.data.status, 'verified');
  const stored = c.db.raw.prepare("SELECT encrypted_credentials FROM connections WHERE organization_id='a' AND provider='shopee'").get();
  assert.ok(stored.encrypted_credentials.startsWith('v1.') && !stored.encrypted_credentials.includes(credentials.secret));
  evidence.checks.push('Conexão verificada e credencial cifrada; banco apenas em memória');
  evidence.pages = [];
  for (const page of [1, 2]) {
    const catalog = await call('POST', '/v1/orgs/a/offers/search', { marketplace: 'shopee', mode: 'catalog', page, limit: 2 });
    assert.equal(catalog.status, 200);
    assert.ok(catalog.data.items.length > 0);
    assert.ok(catalog.data.items.every((i) => i.source === 'api' && i.fetched_at && i.affiliate_link_status === 'source_provided'));
    evidence.pages.push({ page, has_next_page: catalog.data.hasNextPage, items: catalog.data.items.map((i) => ({
      external_id: i.external_id, title: i.title, price_amount: i.price_amount, currency: i.currency,
      discount_rate: i.discount_rate, commission_rate: i.commission_rate, rating: i.rating,
      fetched_at: i.fetched_at, source: i.source, affiliate_host: new URL(i.affiliate_url).host,
      image_host: i.image_url ? new URL(i.image_url).host : null,
    })) });
  }
  evidence.checks.push('Duas páginas reais normalizadas e persistidas, com origem, preço, horário e links permitidos');
  const search = await call('POST', '/v1/orgs/a/offers/search', { marketplace: 'shopee', keywords: 'panela', limit: 2 });
  evidence.keyword_search = { status: search.status, code: search.data.code ?? null, provider_code: search.data.details?.provider_code ?? null, items: search.data.items?.length ?? null };
  assert.ok(search.status === 200 || (search.status === 502 && search.data.code === 'SHOPEE_SYSTEM_ERROR'));
  const isolated = await handler.fetch(new Request('http://localhost:8787/v1/orgs/a/offers'), { ...env, DEV_AUTH_EMAIL: 'bob@example.test' });
  assert.equal(isolated.status, 404);
  const list = await call('GET', '/v1/orgs/a/offers');
  assert.ok(list.data.items.length >= 2);
  evidence.checks.push('Leitura de ofertas persistidas e isolamento de organização');
  evidence.result = search.status === 200 ? 'catalog_and_keyword_search_validated' : 'catalog_validated_keyword_search_blocked_by_provider';
} catch (error) {
  evidence.result = 'failed';
  evidence.failure = { name: error.name, code: error.code ?? 'LIVE_CHECK_FAILED' };
  process.exitCode = 1;
} finally {
  credentials.secret = '';
  credentials.app_id = '';
  c.db.raw.close();
}
console.log(JSON.stringify(evidence, null, 2));

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, aliProduct, reject, ALIEXPRESS } from './helpers.mjs';
import { saveConnection, getCredentials, listConnections } from '../src/connections.mjs';
import { searchOffers } from '../src/offers.mjs';
import { normalizeAliExpressProduct, aliExpressRequest } from '../src/adapters/aliexpress.mjs';

const credentials = { app_key: ALIEXPRESS.appKey, app_secret: ALIEXPRESS.appSecret, tracking_id: ALIEXPRESS.trackingId };

test('AliExpress connection stores encrypted credentials and verifies a signed affiliate API call', async () => {
  const c = makeCtx();
  c.world.aliexpress.products = [aliProduct('1005001234567890')];
  const result = await saveConnection(c.env, c.deps, c.alice, 'a', 'aliexpress', credentials);
  assert.equal(result.status, 'verified');
  assert.deepEqual(await getCredentials(c.env, 'a', 'aliexpress'), credentials);
  assert.ok(!JSON.stringify(await listConnections(c.db, c.alice, 'a')).includes(ALIEXPRESS.appSecret));
  const raw = c.db.raw.prepare("SELECT encrypted_credentials FROM connections WHERE organization_id='a' AND provider='aliexpress'").get().encrypted_credentials;
  assert.ok(raw.startsWith('v1.') && !raw.includes(ALIEXPRESS.appSecret));
  const params = new URLSearchParams(c.world.aliexpress.calls[0].body);
  assert.equal(params.get('target_currency'), 'BRL');
  assert.equal(params.get('ship_to_country'), 'BR');
  assert.equal(params.get('tracking_id'), ALIEXPRESS.trackingId);
  assert.equal(params.get('sign_method'), 'hmac-sha256');
  assert.match(params.get('sign'), /^[A-F0-9]{64}$/);
});

test('AliExpress search normalizes only verified BRL prices and affiliate links from the provider', async () => {
  const c = makeCtx();
  c.world.aliexpress.products = [
    aliProduct('1005001234567891', { product_title: 'SSD 1TB NVMe', target_app_sale_price: '50.25', target_original_price: '67', commission_rate: '4.5%' }),
    aliProduct('1005001234567892', { product_title: 'SSD 2TB NVMe', target_app_sale_price: '80', target_original_price: '100' }),
    aliProduct('1005001234567893', { product_title: 'SSD 512GB', target_app_sale_price: '12', target_app_sale_price_currency: 'USD' }),
  ];
  c.world.aliexpress.totalPages = 3;
  await saveConnection(c.env, c.deps, c.alice, 'a', 'aliexpress', credentials);
  const found = await searchOffers(c.env, c.deps, c.alice, 'a', {
    marketplace: 'aliexpress', keywords: 'SSD', category_id: '1234', page: 2, limit: 20, ranking_mode: 'lowest_price',
  });
  assert.equal(found.items.length, 2);
  assert.equal(found.items[0].price_amount, 50.25);
  assert.equal(found.items[0].currency, 'BRL');
  assert.equal(found.items[0].affiliate_url, 'https://s.click.aliexpress.com/e/1005001234567891');
  assert.equal(found.items[0].affiliate_link_status, 'source_provided');
  assert.equal(found.items[0].commission_rate, 0.045);
  assert.equal(found.items[0].image_url, 'https://ae01.alicdn.com/kf/1005001234567891.jpg');
  assert.equal(found.hasNextPage, true);
  const params = new URLSearchParams(c.world.aliexpress.calls.at(-1).body);
  assert.equal(params.get('page_no'), '2');
  assert.equal(params.get('page_size'), '20');
  assert.equal(params.get('category_ids'), '1234');
  assert.equal(params.get('target_language'), 'PT');
  assert.ok(c.world.aliexpress.calls.every((call) => call.redirect === 'manual'));
});

test('AliExpress catalog query can omit keywords and still page by category', async () => {
  const c = makeCtx();
  c.world.aliexpress.products = [aliProduct('1005001234567894')];
  await saveConnection(c.env, c.deps, c.alice, 'a', 'aliexpress', credentials);
  const found = await searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'aliexpress', mode: 'catalog', category_id: '88' });
  assert.equal(found.items.length, 1);
  const params = new URLSearchParams(c.world.aliexpress.calls.at(-1).body);
  assert.equal(params.has('keywords'), false);
  assert.equal(params.get('category_ids'), '88');
});

test('AliExpress credential validation, permissions, response URL and provider denial are explicit', async () => {
  const c = makeCtx();
  await reject(saveConnection(c.env, c.deps, c.alice, 'a', 'aliexpress', { ...credentials, tracking_id: 'bad id' }), 'INVALID_CREDENTIALS');
  await reject(saveConnection(c.env, c.deps, c.viewer, 'a', 'aliexpress', credentials), 'FORBIDDEN');
  const invalid = normalizeAliExpressProduct(aliProduct('1005001234567895', { product_detail_url: 'https://evil.example/p' }), '2026-11-24 12:00:00');
  assert.equal(invalid.product_url, null);
  c.world.aliexpress.status = 403;
  const result = await saveConnection(c.env, c.deps, c.alice, 'a', 'aliexpress', credentials);
  assert.equal(result.status, 'error');
  assert.equal(result.last_error, 'PROVIDER_UNAUTHORIZED');
});

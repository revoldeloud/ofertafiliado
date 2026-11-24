import { fail } from '../errors.mjs';
import { providerBase } from '../deps.mjs';
import { isAllowedUrl } from '../urls.mjs';

const METHOD = 'aliexpress.affiliate.product.query';
const text = (v, max = 300) => String(v ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const number = (v) => {
  if (v == null || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const percent = (v) => {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const n = Number(String(v).replace('%', '').replace(',', '.').trim());
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n / 100 : null;
};
const currencyPrice = (product, keys) => {
  for (const [valueKey, currencyKey] of keys) {
    const value = number(product?.[valueKey]);
    if (value != null && value > 0 && product?.[currencyKey] === 'BRL') return value;
  }
  return null;
};
const timestamp = (date) => new Date(date.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');

async function signature(params, secret) {
  const joined = Object.keys(params).sort().map((key) => key + String(params[key])).join('');
  const cryptoKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(joined)));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** Signed request to the AliExpress Affiliate Open Platform. Credentials stay server-side. */
export async function aliExpressRequest(env, deps, credentials, method, serviceParams = {}) {
  if (!/^aliexpress\.affiliate\.[a-z.]+$/.test(method)) fail('INVALID_QUERY', 400);
  const params = {
    app_key: credentials.app_key,
    format: 'json',
    method,
    sign_method: 'hmac-sha256',
    timestamp: timestamp(deps.now()),
    v: '2.0',
    ...serviceParams,
  };
  params.sign = await signature(params, credentials.app_secret);
  let response;
  try {
    response = await deps.fetch(providerBase(env, 'ALIEXPRESS'), {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(20000),
      headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8', accept: 'application/json' },
      body: new URLSearchParams(params).toString(),
    });
  } catch { fail('PROVIDER_FAILURE', 502); }
  if (response.status === 401 || response.status === 403) fail('PROVIDER_UNAUTHORIZED', 424);
  if (response.status === 429) fail('RATE_LIMITED', 429);
  let data;
  try { data = await response.json(); } catch { fail('PROVIDER_FAILURE', 502); }
  const error = data?.error_response;
  if (error || !response.ok) {
    const code = String(error?.sub_code ?? error?.code ?? '').slice(0, 60);
    if (/auth|sign|permission|access/i.test(code + ' ' + String(error?.msg ?? ''))) fail('PROVIDER_UNAUTHORIZED', 424, { provider_code: code || undefined });
    if (/rate|limit|quota/i.test(code + ' ' + String(error?.msg ?? ''))) fail('RATE_LIMITED', 429, { provider_code: code || undefined });
    fail('PROVIDER_FAILURE', 502, { provider_code: code || undefined });
  }
  const root = data?.[method.replaceAll('.', '_') + '_response'];
  const result = root?.resp_result;
  if (!result || String(result.resp_code) !== '200' || !result.result) {
    const code = String(result?.resp_code ?? '').slice(0, 60);
    if (code && /auth|sign|permission|access/i.test(String(result?.resp_msg ?? ''))) fail('PROVIDER_UNAUTHORIZED', 424, { provider_code: code });
    fail('PROVIDER_FAILURE', 502, { provider_code: code || undefined });
  }
  return result.result;
}

export function normalizeAliExpressProduct(product, fetchedAt) {
  const id = String(product?.product_id ?? '');
  const title = text(product?.product_title);
  if (!/^\d{5,30}$/.test(id) || !title) return null;
  const price = currencyPrice(product, [
    ['target_app_sale_price', 'target_app_sale_price_currency'],
    ['target_sale_price', 'target_sale_price_currency'],
    ['app_sale_price', 'app_sale_price_currency'],
    ['sale_price', 'sale_price_currency'],
  ]);
  if (price == null) return null;
  const original = currencyPrice(product, [
    ['target_original_price', 'target_original_price_currency'],
    ['original_price', 'original_price_currency'],
  ]);
  const productUrl = typeof product.product_detail_url === 'string' ? product.product_detail_url.replace(/^http:/i, 'https:') : '';
  const rawPromotion = typeof product.promotion_link === 'string' ? product.promotion_link.replace(/^http:/i, 'https:') : '';
  const image = typeof product.product_main_image_url === 'string' ? product.product_main_image_url.replace(/^http:/i, 'https:') : '';
  const reportedDiscount = percent(product.discount);
  return {
    marketplace: 'aliexpress',
    external_id: id,
    title,
    price_amount: price,
    currency: 'BRL',
    product_url: isAllowedUrl(productUrl, 'ae_product') ? productUrl : null,
    affiliate_url: isAllowedUrl(rawPromotion, 'ae_link') ? rawPromotion : null,
    affiliate_link_status: isAllowedUrl(rawPromotion, 'ae_link') ? 'source_provided' : 'unverified',
    image_url: isAllowedUrl(image, 'ae_image') ? image : null,
    discount_rate: reportedDiscount ?? (original != null && original > price ? Math.round((original - price) / original * 10000) / 100 : null),
    commission_rate: percent(product.commission_rate),
    rating: null,
    sales: number(product.lastest_volume),
    fetched_at: fetchedAt,
  };
}

export async function searchAliExpress(env, deps, credentials, { keyword, categoryId = null, page = 1, limit = 20 }) {
  const query = keyword == null ? '' : text(keyword, 150);
  if ((query.length > 0 && query.length < 2) || !Number.isInteger(page) || page < 1 || page > 50
    || !Number.isInteger(limit) || limit < 1 || limit > 50
    || (categoryId != null && !/^\d{1,12}$/.test(String(categoryId)))) fail('INVALID_QUERY', 400);
  const params = {
    fields: 'product_id,product_title,product_detail_url,promotion_link,product_main_image_url,target_app_sale_price,target_app_sale_price_currency,target_sale_price,target_sale_price_currency,target_original_price,target_original_price_currency,app_sale_price,app_sale_price_currency,sale_price,sale_price_currency,original_price,original_price_currency,discount,commission_rate,lastest_volume',
    page_no: String(page),
    page_size: String(limit),
    ship_to_country: 'BR',
    target_currency: 'BRL',
    target_language: 'PT',
    tracking_id: credentials.tracking_id,
  };
  if (query) params.keywords = query;
  if (categoryId != null) params.category_ids = String(categoryId);
  const result = await aliExpressRequest(env, deps, credentials, METHOD, params);
  const raw = result?.products?.product;
  const products = raw == null ? [] : Array.isArray(raw) ? raw : [raw];
  const fetchedAt = deps.now().toISOString().slice(0, 19).replace('T', ' ');
  const items = products.map((p) => normalizeAliExpressProduct(p, fetchedAt)).filter(Boolean);
  const totalPages = number(result.total_page_no);
  return { items, skipped: products.length - items.length, hasNextPage: totalPages != null ? page < totalPages : result.is_finished === false };
}

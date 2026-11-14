import { fail } from '../errors.mjs';
import { providerBase } from '../deps.mjs';
import { isAllowedUrl } from '../urls.mjs';

const sha256hex = async (s) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, '0')).join('');
const num = (v) => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Normaliza um nó de productOfferV2. Dados comerciais vêm exclusivamente da fonte; nada é inventado. */
export function normalizeNode(node, fetchedAt) {
  if (!node || node.itemId === undefined || node.itemId === null) return null;
  const title = clean(node.productName, 300);
  const price = num(node.priceMin);
  if (!title || price === null || price < 0) return null;
  const affiliateOk = isAllowedUrl(node.offerLink, 'shopee_link');
  return {
    marketplace: 'shopee',
    external_id: String(node.itemId).slice(0, 64),
    title,
    price_amount: price,
    price_max: num(node.priceMax),
    currency: 'BRL', // endpoint .com.br; a API não devolve a moeda explicitamente
    product_url: isAllowedUrl(node.productLink, 'shopee_link') ? node.productLink : null,
    affiliate_url: affiliateOk ? node.offerLink : null,
    affiliate_link_status: affiliateOk ? 'source_provided' : 'unverified',
    image_url: isAllowedUrl(node.imageUrl, 'shopee_image') ? node.imageUrl : null,
    discount_rate: num(node.priceDiscountRate),
    commission_rate: num(node.commissionRate), // valor como informado pela fonte
    rating: num(node.ratingStar),
    fetched_at: fetchedAt,
  };
}
export async function searchShopee({ env, deps, appId, secret, keyword, page = 1, limit = 20 }) {
  const kw = clean(keyword, 150);
  if (kw.length < 2) fail('INVALID_QUERY', 400);
  const query = `query { productOfferV2(keyword: ${JSON.stringify(kw)}, page: ${Number(page) | 0}, limit: ${Number(limit) | 0}) { nodes { itemId productName productLink offerLink imageUrl priceMin priceMax priceDiscountRate ratingStar commissionRate } pageInfo { hasNextPage } } }`;
  const body = JSON.stringify({ query });
  const stamp = String(Math.floor(deps.now().getTime() / 1000));
  const signature = await sha256hex(`${appId}${stamp}${body}${secret}`);
  let res, data;
  try {
    res = await deps.fetch(providerBase(env, 'SHOPEE'), {
      method: 'POST', body, signal: AbortSignal.timeout(20000),
      headers: { 'content-type': 'application/json', authorization: `SHA256 Credential=${appId}, Timestamp=${stamp}, Signature=${signature}` },
    });
    data = await res.json();
  } catch { fail('PROVIDER_FAILURE', 502); }
  if (res.status === 429) fail('RATE_LIMITED', 429);
  if (res.status === 401 || res.status === 403) fail('PROVIDER_UNAUTHORIZED', 424);
  if (!res.ok) fail('PROVIDER_FAILURE', 502);
  if (Array.isArray(data.errors) && data.errors.length) {
    const code = String(data.errors[0]?.extensions?.code ?? data.errors[0]?.extensions?.error_code ?? '').slice(0, 40);
    fail('PROVIDER_FAILURE', 502, { provider_code: code || undefined });
  }
  const fetchedAt = deps.now().toISOString().slice(0, 19).replace('T', ' ');
  const block = data?.data?.productOfferV2;
  const nodes = Array.isArray(block?.nodes) ? block.nodes : [];
  const items = nodes.map((n) => normalizeNode(n, fetchedAt)).filter(Boolean);
  return { items, skipped: nodes.length - items.length, hasNextPage: Boolean(block?.pageInfo?.hasNextPage) };
}

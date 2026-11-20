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
export async function searchShopee({ env, deps, appId, secret, keyword, page = 1, limit = 20, sortType = null, categoryId = null }) {
  const kw = clean(keyword, 150);
  if (keyword !== null && kw.length < 2) fail('INVALID_QUERY', 400);
  if (!Number.isInteger(page) || page < 1 || page > 50 || !Number.isInteger(limit) || limit < 1 || limit > 100) fail('INVALID_QUERY', 400);
  if (sortType !== null && sortType !== 1) fail('INVALID_QUERY', 400);
  const filter = keyword === null ? '' : `keyword: ${JSON.stringify(kw)}, `;
  if (categoryId !== null && !/^\d{1,12}$/.test(String(categoryId))) fail('INVALID_QUERY', 400);
  const category = categoryId === null ? '' : `productCatId: ${Number(categoryId)}, `;
  const ordering = sortType === 1 ? 'sortType: 1, ' : '';
  const query = `query { productOfferV2(${filter}${category}${ordering}page: ${page}, limit: ${limit}) { nodes { itemId productName productLink offerLink imageUrl priceMin priceMax priceDiscountRate ratingStar commissionRate } pageInfo { hasNextPage } } }`;
  const body = JSON.stringify({ query });
  let data;
  for (let attempt = 0; attempt < 2; attempt++) {
    const stamp = String(Math.floor(deps.now().getTime() / 1000));
    const signature = await sha256hex(`${appId}${stamp}${body}${secret}`);
    let res;
    try {
      res = await deps.fetch(providerBase(env, 'SHOPEE'), {
        method: 'POST', body, redirect: 'manual', signal: AbortSignal.timeout(20000),
        headers: { 'content-type': 'application/json', authorization: `SHA256 Credential=${appId}, Timestamp=${stamp}, Signature=${signature}` },
      });
    } catch { fail('PROVIDER_FAILURE', 502); }
    if (res.status === 429) fail('RATE_LIMITED', 429);
    if (res.status === 401 || res.status === 403) fail('PROVIDER_UNAUTHORIZED', 424);
    // A Shopee pode responder com erros GraphQL em HTTP 400 ou HTTP 200.
    // Nunca propague a mensagem original: ela pode conter dados da requisição.
    try { data = await res.json(); } catch { fail('PROVIDER_FAILURE', 502); }
    if (!res.ok && (!Array.isArray(data?.errors) || !data.errors.length)) fail('PROVIDER_FAILURE', 502);
    if (!Array.isArray(data?.errors) || !data.errors.length) break;
    const first = data.errors[0];
    const rawCode = String(first?.extensions?.code ?? first?.extensions?.error_code ?? '');
    const messageCode = /(?:error\s*\[|\[)(\d{1,10})\]/i.exec(String(first?.message ?? ''))?.[1] ?? '';
    const code = /^\d{1,10}$/.test(rawCode) ? rawCode : messageCode;
    if (code === '10000' && attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      continue;
    }
    if (code === '10000') fail('SHOPEE_SYSTEM_ERROR', 502, { provider_code: code });
    if (code === '10020') fail('PROVIDER_UNAUTHORIZED', 424, { provider_code: code });
    fail('PROVIDER_FAILURE', 502, { provider_code: code || undefined });
  }
  const fetchedAt = deps.now().toISOString().slice(0, 19).replace('T', ' ');
  const block = data?.data?.productOfferV2;
  if (!block || !Array.isArray(block.nodes) || typeof block.pageInfo?.hasNextPage !== 'boolean') fail('PROVIDER_FAILURE', 502);
  const nodes = block.nodes;
  const items = nodes.map((n) => normalizeNode(n, fetchedAt)).filter(Boolean);
  return { items, skipped: nodes.length - items.length, hasNextPage: Boolean(block?.pageInfo?.hasNextPage) };
}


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
    seller_commission_rate: num(node.sellerCommissionRate),
    shopee_commission_rate: num(node.shopeeCommissionRate),
    commission_amount: num(node.commission),
    sales: num(node.sales),
    shop_id: node.shopId == null ? null : String(node.shopId),
    shop_name: clean(node.shopName, 180) || null,
    product_category_ids: Array.isArray(node.productCatIds) ? node.productCatIds.map(Number).filter(Number.isInteger).slice(0,3) : [],
    shop_type: Array.isArray(node.shopType) ? node.shopType.map(Number).filter(Number.isInteger).slice(0,8) : [],
    offer_period_start: num(node.periodStartTime),
    offer_period_end: num(node.periodEndTime),
    rating: num(node.ratingStar),
    // Só usado quando uma variante do contrato realmente devolve um cupom.
    // productOfferV2 atualmente não documenta esse campo; nunca derivar do título.
    coupon_code: clean(node.couponCode ?? node.coupon ?? node.voucherCode, 80) || null,
    fetched_at: fetchedAt,
  };
}

export async function shopeeRequest({ env, deps, appId, secret, query }) {
  const body = JSON.stringify({ query });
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
  let data;
  try { data = await res.json(); } catch { fail('PROVIDER_FAILURE', 502); }
  if (!res.ok && (!Array.isArray(data?.errors) || !data.errors.length)) fail('PROVIDER_FAILURE', 502);
  if (Array.isArray(data?.errors) && data.errors.length) {
    const first = data.errors[0];
    const rawCode = String(first?.extensions?.code ?? first?.extensions?.error_code ?? '');
    const messageCode = /(?:error\s*\[|\[)(\d{1,10})\]/i.exec(String(first?.message ?? ''))?.[1] ?? '';
    const code = /^\d{1,10}$/.test(rawCode) ? rawCode : messageCode;
    if (code === '10000') fail('SHOPEE_SYSTEM_ERROR', 502, { provider_code: code });
    if (code === '10020') fail('PROVIDER_UNAUTHORIZED', 424, { provider_code: code });
    fail('PROVIDER_FAILURE', 502, { provider_code: code || undefined });
  }
  return data;
}

/** Gera link curto usando a mutação oficial, a partir de URL de produto da Shopee. */
export async function generateShopeeShortLink({ env, deps, appId, secret, originUrl, subIds = [] }) {
  if (!isAllowedUrl(originUrl, 'shopee_link')) fail('INVALID_QUERY', 400);
  const safeSubIds = [...new Set(subIds.map((s) => clean(s, 50)).filter(Boolean))].slice(0, 5);
  const query = `mutation { generateShortLink(input: { originUrl: ${JSON.stringify(originUrl)}${safeSubIds.length ? `, subIds: [${safeSubIds.map((s) => JSON.stringify(s)).join(', ')}]` : ''} }) { shortLink } }`;
  const data = await shopeeRequest({ env, deps, appId, secret, query });
  const link = data?.data?.generateShortLink?.shortLink;
  if (!isAllowedUrl(link, 'shopee_link')) fail('PROVIDER_FAILURE', 502);
  return link;
}
export async function searchShopee({ env, deps, appId, secret, keyword, page = 1, limit = 20, sortType = null, categoryId = null,
  listType = null, matchId = null, itemId = null, shopId = null, isAMSOffer = null, isKeySeller = null }) {
  const kw = clean(keyword, 150);
  if (keyword !== null && kw.length < 2) fail('INVALID_QUERY', 400);
  if (!Number.isInteger(page) || page < 1 || page > 50 || !Number.isInteger(limit) || limit < 1 || limit > 100) fail('INVALID_QUERY', 400);
  if (sortType !== null && ![1,2,3,4,5].includes(sortType)) fail('INVALID_QUERY', 400);
  const integer = (v, max = 9_000_000_000_000_000) => v == null || (Number.isSafeInteger(Number(v)) && Number(v) >= 0 && Number(v) <= max);
  if (listType !== null && ![0,1,2,3,4,5,6].includes(listType)) fail('INVALID_QUERY', 400);
  if (![matchId,itemId,shopId].every((v)=>integer(v)) || !integer(categoryId,2_147_483_647)) fail('INVALID_QUERY', 400);
  if (![isAMSOffer,isKeySeller].every((v)=>v == null || typeof v === 'boolean')) fail('INVALID_QUERY', 400);
  const args = [];
  if (listType !== null) args.push(`listType: ${listType}`);
  if (matchId !== null) args.push(`matchId: ${Number(matchId)}`);
  if (keyword !== null) args.push(`keyword: ${JSON.stringify(kw)}`);
  if (sortType !== null) args.push(`sortType: ${sortType}`);
  if (itemId !== null) args.push(`itemId: ${Number(itemId)}`);
  if (shopId !== null) args.push(`shopId: ${Number(shopId)}`);
  if (categoryId !== null) args.push(`productCatId: ${Number(categoryId)}`);
  if (isAMSOffer !== null) args.push(`isAMSOffer: ${isAMSOffer}`);
  if (isKeySeller !== null) args.push(`isKeySeller: ${isKeySeller}`);
  args.push(`page: ${page}`, `limit: ${limit}`);
  const query = `query { productOfferV2(${args.join(', ')}) { nodes { itemId commissionRate sellerCommissionRate shopeeCommissionRate commission sales imageUrl productName shopName productLink offerLink periodStartTime periodEndTime priceMin priceMax productCatIds ratingStar priceDiscountRate shopId shopType } pageInfo { page limit hasNextPage scrollId } } }`;
  let data;
  for (let attempt = 0; attempt < 2; attempt++) {
    try { data = await shopeeRequest({ env, deps, appId, secret, query }); } catch (e) {
      const code = e?.extra?.provider_code;
    if (code === '10000' && attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      continue;
    }
      throw e;
    }
    break;
  }
  const fetchedAt = deps.now().toISOString().slice(0, 19).replace('T', ' ');
  const block = data?.data?.productOfferV2;
  if (!block || !Array.isArray(block.nodes) || typeof block.pageInfo?.hasNextPage !== 'boolean') fail('PROVIDER_FAILURE', 502);
  const nodes = block.nodes;
  const items = nodes.map((n) => normalizeNode(n, fetchedAt)).filter(Boolean);
  return { items, skipped: nodes.length - items.length, hasNextPage: Boolean(block?.pageInfo?.hasNextPage), cursor: block.pageInfo.scrollId ?? null };
}


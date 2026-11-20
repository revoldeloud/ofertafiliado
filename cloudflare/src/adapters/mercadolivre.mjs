import { fail } from '../errors.mjs';
import { isAllowedUrl } from '../urls.mjs';

const BASE = 'https://api.mercadolibre.com';
export async function mlRequest(env, deps, token, path, form = null) {
  // Path is constructed internally; no external redirects or caller-selected host.
  if (!path.startsWith('/') || path.startsWith('//')) fail('INVALID_QUERY',400);
  let res;
  try { res = await deps.fetch(BASE + path, { method: form ? 'POST' : 'GET', redirect: 'manual', signal: AbortSignal.timeout(20000),
    headers: { ...(form ? { 'content-type':'application/x-www-form-urlencoded' } : { authorization:`Bearer ${token}` }), accept:'application/json' },
    ...(form ? { body:new URLSearchParams(form).toString() } : {}),
  }); } catch { fail('PROVIDER_FAILURE',502); }
  if (res.status === 401) fail('PROVIDER_UNAUTHORIZED',424);
  if (res.status === 403) fail('ML_ACCESS_DENIED',424);
  if (res.status === 429) fail('RATE_LIMITED',429);
  if (!res.ok) fail('PROVIDER_FAILURE',502);
  try { return await res.json(); } catch { fail('PROVIDER_FAILURE',502); }
}
const number = v => v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
export function normalizeMl(item, fetchedAt) {
  const price = number(item?.price), original = number(item?.original_price);
  if (!item || !/^MLB\d{3,30}$/.test(item.id) || typeof item.title !== 'string' || !item.title.trim() || price == null || price <= 0 || item.currency_id !== 'BRL') return null;
  const url = typeof item.permalink === 'string' ? item.permalink.replace(/^http:/,'https:') : '';
  if (!isAllowedUrl(url,'ml_product')) return null;
  const image = item.secure_thumbnail ?? item.thumbnail?.replace(/^http:/,'https:');
  return { marketplace:'mercado_livre',external_id:item.id,title:item.title.replace(/[\x00-\x1f]/g,' ').slice(0,300),price_amount:price,currency:'BRL',
    product_url:url,affiliate_url:null,affiliate_link_status:'unverified',image_url:isAllowedUrl(image,'ml_image') ? image : null,
    discount_rate:original != null && original > price ? Math.round((original-price)/original*10000)/100 : null,
    commission_rate:null,rating:null,fetched_at:fetchedAt };
}
export async function searchMl(env, deps, token, { keyword, categoryId = null, page = 1, limit = 20 }) {
  if (!Number.isInteger(page) || page < 1 || page > 50 || !Number.isInteger(limit) || limit < 1 || limit > 50) fail('INVALID_QUERY',400);
  if (categoryId && !/^MLB\d{1,12}$/.test(categoryId)) fail('INVALID_QUERY',400);
  const offset = (page-1)*limit;
  if (offset >= 1000) return { items:[],skipped:0,hasNextPage:false };
  const q = new URLSearchParams({q:keyword || '',limit:String(limit),offset:String(offset)});
  if (categoryId) q.set('category',categoryId);
  const data = await mlRequest(env,deps,token,'/sites/MLB/search?'+q);
  if (!Array.isArray(data.results) || !data.paging || !Number.isFinite(data.paging.total)) fail('PROVIDER_FAILURE',502);
  const items=data.results.map(n=>normalizeMl(n,deps.now().toISOString().slice(0,19).replace('T',' '))).filter(Boolean);
  return { items,skipped:data.results.length-items.length,hasNextPage:offset+limit<Math.min(data.paging.total,1000) };
}

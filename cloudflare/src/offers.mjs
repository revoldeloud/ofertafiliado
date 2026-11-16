import { fail } from './errors.mjs';
import { requireRole } from './guards.mjs';
import { auditNow } from './audit.mjs';
import { getCredentials, markConnectionError } from './connections.mjs';
import { searchShopee } from './adapters/shopee.mjs';

const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Filtros determinísticos por regra da campanha (preço e exclusões). */
export function filterOffers(items, rules = {}) {
  const banned = String(rules.exclude_keywords || '').split(',').map((s) => fold(s).trim()).filter(Boolean);
  return items.filter((o) => {
    if (rules.min_price != null && o.price_amount < rules.min_price) return false;
    if (rules.max_price != null && o.price_amount > rules.max_price) return false;
    const title = fold(o.title);
    return !banned.some((b) => title.includes(b));
  });
}
/** Ranking determinístico: maior desconto informado, melhor nota, menor preço, id. Não usa IA nem comissões. */
export const rankOffers = (items) => [...items].sort((a, b) =>
  (b.discount_rate ?? 0) - (a.discount_rate ?? 0) || (b.rating ?? 0) - (a.rating ?? 0) || a.price_amount - b.price_amount || a.external_id.localeCompare(b.external_id));

const COLS = 'id,marketplace,external_id,title,price_amount,currency,product_url,affiliate_url,affiliate_link_status,image_url,discount_rate,commission_rate,rating,fetched_at,source';
/** Upsert por (org, marketplace, external_id) e retorno dos registros persistidos com seus ids. */
export async function persistOffers(db, org, items) {
  if (!items.length) return [];
  await db.batch(items.map((o) => db.prepare(`INSERT INTO offers(id,organization_id,marketplace,external_id,title,price_amount,currency,product_url,affiliate_url,affiliate_link_status,fetched_at,image_url,discount_rate,commission_rate,rating,source) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'api')
    ON CONFLICT(organization_id,marketplace,external_id) DO UPDATE SET title=excluded.title,price_amount=excluded.price_amount,currency=excluded.currency,product_url=excluded.product_url,affiliate_url=excluded.affiliate_url,affiliate_link_status=excluded.affiliate_link_status,fetched_at=excluded.fetched_at,image_url=excluded.image_url,discount_rate=excluded.discount_rate,commission_rate=excluded.commission_rate,rating=excluded.rating`)
    .bind(crypto.randomUUID(), org, o.marketplace, o.external_id, o.title, o.price_amount, o.currency, o.product_url, o.affiliate_url, o.affiliate_link_status, o.fetched_at, o.image_url, o.discount_rate, o.commission_rate, o.rating)));
  const ids = items.map((o) => o.external_id);
  const rows = await db.prepare(`SELECT ${COLS} FROM offers WHERE organization_id=? AND marketplace='shopee' AND external_id IN (${ids.map(() => '?').join(',')})`).bind(org, ...ids).all();
  const priceMax = new Map(items.map((o) => [o.external_id, o.price_max]));
  return rows.results.map((r) => ({ ...r, price_max: priceMax.get(r.external_id) ?? null }));
}
/** Busca real via adaptador oficial; ofertas persistidas com origem e horário da coleta. */
export async function runShopeeSearch(env, deps, org, { keyword, limit = 20, page = 1 }) {
  const creds = await getCredentials(env, org, 'shopee');
  try {
    const found = await searchShopee({ env, deps, appId: creds.app_id, secret: creds.secret, keyword, page, limit });
    return { items: await persistOffers(env.DB, org, found.items), skipped: found.skipped, hasNextPage: found.hasNextPage };
  } catch (e) {
    if (e && e.code === 'PROVIDER_UNAUTHORIZED') await env.DB.batch([markConnectionError(env.DB, org, 'shopee', 'PROVIDER_UNAUTHORIZED')]);
    throw e;
  }
}
export async function searchOffers(env, deps, identity, org, input) {
  await requireRole(env.DB, identity, org, 'write');
  const i = input || {};
  if (i.marketplace === 'mercado_livre') fail('UNSUPPORTED', 501, { reason: 'Mercado Livre: geração de link afiliado sem API oficial validada.' });
  if (i.marketplace !== 'shopee') fail('INVALID_QUERY', 400);
  const mode = i.mode === undefined ? 'search' : i.mode;
  if (!['search', 'catalog'].includes(mode)) fail('INVALID_QUERY', 400);
  const keyword = [i.niche, i.keywords].filter((s) => typeof s === 'string').join(' ').trim();
  const limit = i.limit === undefined ? 20 : i.limit, page = i.page === undefined ? 1 : i.page;
  if ((mode === 'search' ? keyword.length < 2 || keyword.length > 150 : keyword.length !== 0) || !Number.isInteger(limit) || limit < 1 || limit > 30 || !Number.isInteger(page) || page < 1 || page > 50) fail('INVALID_QUERY', 400);
  const found = await runShopeeSearch(env, deps, org, { keyword: mode === 'catalog' ? null : keyword, limit, page });
  await env.DB.batch([auditNow(env.DB, org, identity.userId, 'offers.searched', 'marketplace', 'shopee')]);
  return { ...found, mode, items: rankOffers(found.items) };
}
export async function listOffers(db, identity, org) {
  await requireRole(db, identity, org);
  return (await db.prepare(`SELECT ${COLS} FROM offers WHERE organization_id=? ORDER BY fetched_at DESC,id LIMIT 100`).bind(org).all()).results;
}

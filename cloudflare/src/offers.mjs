import { fail } from './errors.mjs';
import { requireRole } from './guards.mjs';
import { auditNow } from './audit.mjs';
import { getCredentials, markConnectionError } from './connections.mjs';
import { searchShopee } from './adapters/shopee.mjs';
import { isOfferRelevant, offerRelevance } from './relevance.mjs';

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

// Apenas preços que o sistema observou em consultas anteriores, nunca priceMax
// (que representa variações) nem uma estimativa invertida do percentual de desconto.
const comparison = "p.offer_id=offers.id AND p.price_amount>offers.price_amount AND p.observed_at<offers.fetched_at AND p.observed_at>=datetime(offers.fetched_at,'-7 days')";
export const priceHistoryColumns = [
  "(SELECT p.price_amount FROM offer_price_observations p WHERE " + comparison + " ORDER BY p.observed_at DESC LIMIT 1) AS previous_price_amount",
  "(SELECT p.observed_at FROM offer_price_observations p WHERE " + comparison + " ORDER BY p.observed_at DESC LIMIT 1) AS previous_price_observed_at",
].join(',');
const COLS = 'offers.id,offers.marketplace,offers.external_id,offers.title,offers.price_amount,offers.currency,offers.product_url,offers.affiliate_url,offers.affiliate_link_status,offers.image_url,offers.discount_rate,offers.commission_rate,offers.rating,offers.fetched_at,offers.source,' + priceHistoryColumns;

/** Salva o valor observado, de forma transacional, quando muda entre consultas.
 * A observação é por produto e organização, não por SKU: a mensagem informa esta limitação. */
export async function persistOffers(db, org, items) {
  if (!items.length) return [];
  const statements = items.map((o) => db.prepare(`INSERT INTO offers(id,organization_id,marketplace,external_id,title,price_amount,currency,product_url,affiliate_url,affiliate_link_status,fetched_at,image_url,discount_rate,commission_rate,rating,source) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'api')
    ON CONFLICT(organization_id,marketplace,external_id) DO UPDATE SET title=excluded.title,price_amount=excluded.price_amount,currency=excluded.currency,product_url=excluded.product_url,affiliate_url=excluded.affiliate_url,affiliate_link_status=excluded.affiliate_link_status,fetched_at=excluded.fetched_at,image_url=excluded.image_url,discount_rate=excluded.discount_rate,commission_rate=excluded.commission_rate,rating=excluded.rating
    WHERE excluded.fetched_at >= offers.fetched_at`)
    .bind(crypto.randomUUID(), org, o.marketplace, o.external_id, o.title, o.price_amount, o.currency, o.product_url, o.affiliate_url, o.affiliate_link_status, o.fetched_at, o.image_url, o.discount_rate, o.commission_rate, o.rating));
  for (const o of items) statements.push(db.prepare(`INSERT OR IGNORE INTO offer_price_observations(offer_id,organization_id,observed_at,price_amount)
    SELECT offers.id,offers.organization_id,offers.fetched_at,offers.price_amount FROM offers
    WHERE offers.organization_id=? AND offers.marketplace=? AND offers.external_id=? AND offers.fetched_at=? AND offers.price_amount=?
      AND NOT EXISTS (SELECT 1 FROM offer_price_observations p WHERE p.offer_id=offers.id
        AND p.price_amount=offers.price_amount AND p.observed_at=(SELECT MAX(q.observed_at) FROM offer_price_observations q WHERE q.offer_id=offers.id))`)
    .bind(org, o.marketplace, o.external_id, o.fetched_at, o.price_amount));
  await db.batch(statements);
  const ids = [...new Set(items.map((o) => o.external_id))];
  const rows = await db.prepare(`SELECT ${COLS} FROM offers WHERE organization_id=? AND marketplace='shopee' AND external_id IN (${ids.map(() => '?').join(',')})`).bind(org, ...ids).all();
  const priceMax = new Map(items.map((o) => [o.external_id, o.price_max]));
  const byId = new Map(rows.results.map((r) => [r.external_id, r]));
  return items.map((o) => byId.get(o.external_id)).filter(Boolean)
    .map((r) => ({ ...r, price_max: priceMax.get(r.external_id) ?? null }));
}
/** Busca real via adaptador oficial; ofertas persistidas com origem e horário da coleta. */
export async function runShopeeSearch(env, deps, org, { keyword, limit = 20, page = 1, relevanceQuery = null, sortType = null }) {
  const creds = await getCredentials(env, org, 'shopee');
  try {
    const found = await searchShopee({ env, deps, appId: creds.app_id, secret: creds.secret, keyword, page, limit, sortType });
    const relevant = relevanceQuery ? found.items.filter((o) => isOfferRelevant(o.title, relevanceQuery)) : found.items;
    return { items: await persistOffers(env.DB, org, relevant), skipped: found.skipped + found.items.length - relevant.length, hasNextPage: found.hasNextPage };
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
  const niche = typeof i.niche === 'string' ? i.niche.trim() : '';
  const keywords = typeof i.keywords === 'string' ? i.keywords.trim() : '';
  // Termos específicos prevalecem sobre a categoria ampla. Concatenar ambos
  // confundia o produto pesquisado e não garantia relevância dos resultados.
  const keyword = keywords || niche;
  const limit = i.limit === undefined ? 20 : i.limit;
  const page = i.page === undefined ? 1 : i.page;
  if ((mode === 'search' ? keyword.length < 2 || keyword.length > 150 : niche.length > 0 || keywords.length > 0)
    || !Number.isInteger(limit) || limit < 1 || limit > 30
    || !Number.isInteger(page) || page < 1 || page > 50) fail('INVALID_QUERY', 400);
  let found, items, hasNextPage;
  if (mode === 'catalog') {
    found = await runShopeeSearch(env, deps, org, { keyword: null, limit, page });
    items = rankOffers(found.items);
    hasNextPage = found.hasNextPage;
  } else {
    // Duas páginas de interface são atendidas pela mesma página Shopee.
    // Assim o botão Próxima não exige a frágil page=2 na primeira navegação.
    // Busca sempre preserva os termos; NUNCA há fallback silencioso ao catálogo.
    const providerLimit = limit * 2;
    const providerPage = Math.floor((page - 1) / 2) + 1;
    const offset = ((page - 1) % 2) * limit;
    found = await runShopeeSearch(env, deps, org, {
      keyword, limit: providerLimit, page: providerPage, relevanceQuery: keyword, sortType: 1,
    });
    // Mantém a relevância da ordem retornada pela API: o maior desconto não
    // deve colocar um produto sem relação à frente de produtos pertinentes.
    const ranked = found.items.map((offer, index) => ({ offer, index, score: offerRelevance(offer.title, keyword) }))
      .sort((a, b) => b.score - a.score || (b.offer.discount_rate ?? 0) - (a.offer.discount_rate ?? 0) || a.index - b.index)
      .map((entry) => entry.offer);
    items = ranked.slice(offset, offset + limit);
    hasNextPage = ranked.length > offset + limit
      || (offset + limit >= providerLimit && found.hasNextPage && ranked.length >= providerLimit);
  }
  await env.DB.batch([auditNow(env.DB, org, identity.userId, 'offers.searched', 'marketplace', 'shopee')]);
  return { ...found, mode, items, hasNextPage };

}
export async function listOffers(db, identity, org) {
  await requireRole(db, identity, org);
  return (await db.prepare(`SELECT ${COLS} FROM offers WHERE organization_id=? ORDER BY fetched_at DESC,id LIMIT 100`).bind(org).all()).results;
}

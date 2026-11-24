import { searchMl, mlRequest } from './adapters/mercadolivre.mjs';
import { replaceCredentials } from './connections.mjs';
import { fail } from './errors.mjs';
import { requireRole } from './guards.mjs';
import { auditNow } from './audit.mjs';
import { getCredentials, markConnectionError } from './connections.mjs';
import { searchShopee, generateShopeeShortLink } from './adapters/shopee.mjs';
import { searchAliExpress } from './adapters/aliexpress.mjs';
import { isOfferStrictlyRelevant, offerRelevance } from './relevance.mjs';

const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Filtros determinísticos por regra da campanha (preço e exclusões). */
export function filterOffers(items, rules = {}) {
  const banned = String(rules.exclude_keywords || '').split(',').map((s) => fold(s).trim()).filter(Boolean);
  return items.filter((o) => {
    if (rules.min_price != null && o.price_amount < rules.min_price) return false;
    if (rules.max_price != null && o.price_amount > rules.max_price) return false;
    if (rules.min_discount != null && (o.discount_rate == null || o.discount_rate < rules.min_discount)) return false;
    if (rules.min_commission != null && (o.commission_rate == null || o.commission_rate < rules.min_commission)) return false;
    if (rules.min_rating != null && (o.rating == null || o.rating < rules.min_rating)) return false;
    const title = fold(o.title);
    return !banned.some((b) => title.includes(b));
  });
}
/** Curadoria determinística, usando apenas preço e sinais comerciais recebidos da fonte. */
export const rankOffers = (items, mode = 'best_deal') => [...items].sort((a, b) => {
  if (mode === 'lowest_price') return a.price_amount - b.price_amount
    || (b.discount_rate ?? 0) - (a.discount_rate ?? 0)
    || (b.rating ?? 0) - (a.rating ?? 0)
    || a.external_id.localeCompare(b.external_id);
  const drop = (o) => o.previous_price_amount > o.price_amount
    ? (o.previous_price_amount - o.price_amount) / o.previous_price_amount : 0;
  return drop(b) - drop(a)
    || (b.discount_rate ?? 0) - (a.discount_rate ?? 0)
    || (b.rating ?? 0) - (a.rating ?? 0)
    || (b.sales ?? 0) - (a.sales ?? 0)
    || (b.commission_rate ?? 0) - (a.commission_rate ?? 0)
    || a.price_amount - b.price_amount
    || a.external_id.localeCompare(b.external_id);
});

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
    ON CONFLICT(organization_id,marketplace,external_id) DO UPDATE SET title=excluded.title,price_amount=excluded.price_amount,currency=excluded.currency,product_url=excluded.product_url,affiliate_url=CASE WHEN offers.marketplace='mercado_livre' AND offers.affiliate_link_status='user_authorized' THEN offers.affiliate_url ELSE excluded.affiliate_url END,affiliate_link_status=CASE WHEN offers.marketplace='mercado_livre' AND offers.affiliate_link_status='user_authorized' THEN offers.affiliate_link_status ELSE excluded.affiliate_link_status END,fetched_at=excluded.fetched_at,image_url=excluded.image_url,discount_rate=excluded.discount_rate,commission_rate=excluded.commission_rate,rating=excluded.rating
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
  const rows = await db.prepare(`SELECT ${COLS} FROM offers WHERE organization_id=? AND marketplace=? AND external_id IN (${ids.map(() => '?').join(',')})`).bind(org, items[0].marketplace, ...ids).all();
  const priceMax = new Map(items.map((o) => [o.external_id, o.price_max]));
  const byId = new Map(rows.results.map((r) => [r.external_id, r]));
  const sourceById = new Map(items.map((o)=>[o.external_id,o]));
  return items.map((o) => byId.get(o.external_id)).filter(Boolean)
    .map((r) => {
      const source=sourceById.get(r.external_id);
      return { ...r, price_max: priceMax.get(r.external_id) ?? null,
        sales:source.sales??null,shop_id:source.shop_id??null,shop_name:source.shop_name??null,
        seller_commission_rate:source.seller_commission_rate??null,shopee_commission_rate:source.shopee_commission_rate??null,
        commission_amount:source.commission_amount??null,product_category_ids:source.product_category_ids??[],shop_type:source.shop_type??[],
        offer_period_start:source.offer_period_start??null,offer_period_end:source.offer_period_end??null };
    });
}
export async function runAliExpressSearch(env, deps, org, query) {\n  const creds = await getCredentials(env, org, 'aliexpress');\n  const found = await searchAliExpress(env, deps, creds, query);\n  const items = query.relevanceQuery ? found.items.filter(o => isOfferStrictlyRelevant(o.title, query.relevanceQuery)) : found.items;\n  return { ...found, items: await persistOffers(env.DB, org, items) };\n}\nexport async function runMlSearch(env, deps, org, query) {
  let creds = await getCredentials(env,org,'mercado_livre');
  let found;
  try { found = await searchMl(env,deps,creds.access_token,query); }
  catch (e) {
    if (e.code !== 'PROVIDER_UNAUTHORIZED' || !creds.refresh_token) throw e;
    // A durable lease prevents concurrent use of a rotating refresh token.
    const claim = crypto.randomUUID(), now = deps.now().toISOString();
    const lease = await env.DB.prepare('INSERT INTO token_refresh_locks(organization_id,claim_id,expires_at) VALUES(?,?,?) ON CONFLICT(organization_id) DO UPDATE SET claim_id=excluded.claim_id,expires_at=excluded.expires_at WHERE token_refresh_locks.expires_at<=?').bind(org,claim,new Date(deps.now().getTime()+60000).toISOString(),now).run();
    if(!lease.meta.changes) fail('RATE_LIMITED',429);
    try {
    const latest=await getCredentials(env,org,'mercado_livre');
    if(latest.access_token!==creds.access_token) { creds=latest; } else {
    // Official refresh; rotated tokens remain encrypted and are never logged.
    const token = await mlRequest(env,deps,null,'/oauth/token',{ grant_type:'refresh_token',client_id:creds.client_id,client_secret:creds.client_secret,refresh_token:creds.refresh_token });
    if (typeof token.access_token !== 'string' || typeof token.refresh_token !== 'string') fail('PROVIDER_FAILURE',502);
    const next = {...creds,access_token:token.access_token,refresh_token:token.refresh_token};
    if (!await replaceCredentials(env,org,'mercado_livre',creds,next)) creds = await getCredentials(env,org,'mercado_livre');
    else creds = next;
    }
    } finally { await env.DB.prepare('DELETE FROM token_refresh_locks WHERE organization_id=? AND claim_id=?').bind(org,claim).run(); }
    found = await searchMl(env,deps,creds.access_token,query);
  }
  const items = query.relevanceQuery ? found.items.filter(o=>isOfferStrictlyRelevant(o.title,query.relevanceQuery)) : found.items;
  return {...found,items:await persistOffers(env.DB,org,items)};
}
/** Busca real via adaptador oficial; ofertas persistidas com origem e horário da coleta. */
export async function runShopeeSearch(env, deps, org, { keyword, limit = 20, page = 1, relevanceQuery = null, sortType = null, categoryId = null,
  listType = null, matchId = null, itemId = null, shopId = null, isAMSOffer = null, isKeySeller = null }) {
  const creds = await getCredentials(env, org, 'shopee');
  try {
    const found = await searchShopee({ env, deps, appId: creds.app_id, secret: creds.secret, keyword, page, limit, sortType, categoryId, listType, matchId, itemId, shopId, isAMSOffer, isKeySeller });
    const relevant = relevanceQuery ? found.items.filter((o) => isOfferStrictlyRelevant(o.title, relevanceQuery)) : found.items;
    return { items: await persistOffers(env.DB, org, relevant), skipped: found.skipped + found.items.length - relevant.length, hasNextPage: found.hasNextPage };
  } catch (e) {
    if (e && e.code === 'PROVIDER_UNAUTHORIZED') await env.DB.batch([markConnectionError(env.DB, org, 'shopee', 'PROVIDER_UNAUTHORIZED')]);
    throw e;
  }
}
export async function searchOffers(env, deps, identity, org, input) {
  await requireRole(env.DB, identity, org, 'write');
  const i = input || {};
  if (!['shopee','mercado_livre','aliexpress'].includes(i.marketplace)) fail('INVALID_QUERY', 400);
  const mode = i.mode === undefined ? 'search' : i.mode;
  if (!['search', 'catalog'].includes(mode)) fail('INVALID_QUERY', 400);
  const niche = typeof i.niche === 'string' ? i.niche.trim() : '';
  const rawKeywords = typeof i.keywords === 'string' ? i.keywords.trim() : '';
  const keywordTerms = [...new Set(rawKeywords.split(',').map(x=>x.trim()).filter(Boolean))];
  const keyword = keywordTerms.join(' ');
  const limit = i.limit === undefined ? 20 : i.limit;
  const page = i.page === undefined ? 1 : i.page;
  const rankingMode = i.ranking_mode === undefined ? 'best_deal' : i.ranking_mode;
  if ((mode === 'search' ? !keywordTerms.length || keyword.length < 2 || keyword.length > 150 : niche.length > 0 || rawKeywords.length > 0)
    || !Number.isInteger(limit) || limit < 1 || limit > 30
    || !Number.isInteger(page) || page < 1 || page > 50
    || !['best_deal','lowest_price'].includes(rankingMode)) fail('INVALID_QUERY', 400);
  const filters = {};
  for (const [key,max] of [['min_discount',100],['min_commission',1],['min_rating',5],['min_price',1e7],['max_price',1e7]]) {
    if (i[key] != null && (typeof i[key] !== 'number' || !Number.isFinite(i[key]) || i[key] < 0 || i[key] > max)) fail('INVALID_QUERY',400);
    filters[key] = i[key];
  }
  const categoryId = i.category_id == null || i.category_id === '' ? null : i.category_id;
  if (categoryId !== null && (typeof categoryId !== 'string' || !/^(?:MLB)?\d{1,12}$/.test(categoryId))) fail('INVALID_QUERY',400);
  if (i.marketplace === 'aliexpress') {\n    const result = await runAliExpressSearch(env, deps, org, { keyword: mode === 'catalog' ? null : keyword, categoryId, page, limit, relevanceQuery: mode === 'catalog' ? null : keyword });\n    await env.DB.batch([auditNow(env.DB, org, identity.userId, 'offers.searched', 'marketplace', 'aliexpress')]);\n    return { ...result, mode, items: rankOffers(filterOffers(result.items, filters), rankingMode) };\n  }\n  if (i.marketplace === 'mercado_livre') {
    const result = await runMlSearch(env,deps,org,{keyword:mode === 'catalog' ? null : keyword,categoryId,page,limit,relevanceQuery:mode === 'catalog' ? null : keyword});
    await env.DB.batch([auditNow(env.DB,org,identity.userId,'offers.searched','marketplace','mercado_livre')]);
    return {...result,mode,items:rankOffers(filterOffers(result.items,filters),rankingMode),affiliate_generation:'unavailable',notice:'Links de afiliado Mercado Livre exigem geração autorizada no painel oficial.'};
  }
  let found, items, hasNextPage;
  if (mode === 'catalog') {
    found = await runShopeeSearch(env, deps, org, { keyword: null, limit, page, categoryId });
    items = rankOffers(found.items,rankingMode);
    hasNextPage = found.hasNextPage;
  } else {
    // Duas páginas de interface são atendidas pela mesma página Shopee.
    // Assim o botão Próxima não exige a frágil page=2 na primeira navegação.
    // Busca sempre preserva os termos; NUNCA há fallback silencioso ao catálogo.
    const providerLimit = limit * 2;
    const providerPage = Math.floor((page - 1) / 2) + 1;
    const offset = ((page - 1) % 2) * limit;
    found = await runShopeeSearch(env, deps, org, {
      keyword, limit: providerLimit, page: providerPage, relevanceQuery: keyword, sortType: i.sort_type ?? 1, categoryId,
      listType:i.list_type ?? null,matchId:i.match_id ?? null,itemId:i.item_id ?? null,shopId:i.shop_id ?? null,
      isAMSOffer:i.is_ams_offer ?? null,isKeySeller:i.is_key_seller ?? null,
    });
    // Mantém a relevância da ordem retornada pela API: o maior desconto não
    // deve colocar um produto sem relação à frente de produtos pertinentes.
    const priority = new Map(rankOffers(found.items, rankingMode).map((offer, index) => [offer.external_id, index]));
    const ranked = found.items.map((offer, index) => ({ offer, index, score: offerRelevance(offer.title, keyword) }))
      .sort((a, b) => b.score - a.score || priority.get(a.offer.external_id) - priority.get(b.offer.external_id) || a.index - b.index)
      .map((entry) => entry.offer);
    items = ranked.slice(offset, offset + limit);
    hasNextPage = ranked.length > offset + limit
      || (offset + limit >= providerLimit && found.hasNextPage && ranked.length >= providerLimit);
  }
  await env.DB.batch([auditNow(env.DB, org, identity.userId, 'offers.searched', 'marketplace', 'shopee')]);
  return { ...found, mode, items: filterOffers(items,filters), hasNextPage };

}
export async function listOffers(db, identity, org) {
  await requireRole(db, identity, org);
  return (await db.prepare(`SELECT ${COLS} FROM offers WHERE organization_id=? ORDER BY fetched_at DESC,id LIMIT 100`).bind(org).all()).results;
}

/** Encurta um link de produto Shopee já persistido e autorizado pela API. */
export async function shortenShopeeOffer(env, deps, identity, org, id) {
  await requireRole(env.DB, identity, org, 'write');
  const offer = await env.DB.prepare(`SELECT product_url,affiliate_url FROM offers WHERE id=? AND organization_id=? AND marketplace='shopee'`).bind(id, org).first();
  if (!offer?.product_url) fail('NOT_FOUND', 404);
  const creds = await getCredentials(env, org, 'shopee');
  const url = await generateShopeeShortLink({ env, deps, appId: creds.app_id, secret: creds.secret, originUrl: offer.product_url });
  await env.DB.batch([
    env.DB.prepare(`UPDATE offers SET affiliate_url=?,affiliate_link_status='source_provided' WHERE id=? AND organization_id=? AND marketplace='shopee'`).bind(url, id, org),
    auditNow(env.DB, org, identity.userId, 'offers.shopee_short_link_generated', 'offer', id),
  ]);
  return { affiliate_url: url, affiliate_link_status: 'source_provided' };
}


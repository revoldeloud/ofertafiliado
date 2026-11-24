import { requireRole } from './guards.mjs';
import { fail } from './errors.mjs';
import { auditIfChanged, auditNow } from './audit.mjs';
import { runMlSearch, runShopeeSearch, runAliExpressSearch, filterOffers } from './offers.mjs';
import { ts, parseTs, HOUR } from './time.mjs';
import { createJob } from './publications.mjs';
import { DomainError } from './errors.mjs';

const MAX_PER_ORG = 20;
const MAX_PER_TICK = 3;
const LOCK_TTL_MS = 10 * 60_000;
const validMarketplace = (v) => ['shopee', 'mercado_livre', 'aliexpress'].includes(v);
const validateFilters = (input) => {
  const out = {};
  for (const [key, max] of [['min_price', 1e7], ['max_price', 1e7], ['min_discount', 100], ['min_rating', 5]]) {
    const v = input[key];
    if (v != null && (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > max)) fail('INVALID_QUERY', 400);
    out[key] = v ?? null;
  }
  if (out.min_price != null && out.max_price != null && out.min_price > out.max_price) fail('INVALID_QUERY', 400);
  return out;
};
function toPublic(row) {
  return { ...row, category_id: row.category_id || null, active: row.status === 'active' };
}

export async function createSearchMonitor(env, identity, org, input = {}, now = new Date()) {
  const db = env.DB;
  await requireRole(db, identity, org, 'write');
  const marketplace = input.marketplace;
  const keyword = typeof input.keyword === 'string' ? input.keyword.trim().replace(/\s+/g, ' ') : '';
  const interval = input.interval_minutes ?? 60;
  const category = input.category_id == null || input.category_id === '' ? null : String(input.category_id);
  if (!validMarketplace(marketplace) || keyword.length < 2 || keyword.length > 150 || keyword.includes(',')
    || !Number.isInteger(interval) || interval < 60 || interval > 1440
    || (category !== null && !/^(?:MLB)?\d{1,12}$/.test(category))) fail('INVALID_QUERY', 400);
  const filters = validateFilters(input);
  const connection = await db.prepare("SELECT status FROM connections WHERE organization_id=? AND provider=?").bind(org, marketplace).first();
  if (connection?.status !== 'verified') fail('CONNECTION_NOT_VERIFIED', 409);
  const id = crypto.randomUUID();
  const nowText = ts(now);
  const next = ts(new Date(now.getTime() + interval * 60_000));
  await db.batch([
    db.prepare(`INSERT INTO search_monitors(id,organization_id,marketplace,keyword,category_id,interval_minutes,min_price,max_price,min_discount,min_rating,status,next_run_at,created_by)
      SELECT ?,?,?,?,?,?,?,?,?,?,'active',?,? WHERE (SELECT count(*) FROM search_monitors WHERE organization_id=?)<?`)
      .bind(id, org, marketplace, keyword, category, interval, filters.min_price, filters.max_price, filters.min_discount, filters.min_rating, next, identity.userId, org, MAX_PER_ORG),
    auditIfChanged(db, org, identity.userId, 'search_monitor.created', 'search_monitor', id),
  ]);
  if (!await db.prepare('SELECT id FROM search_monitors WHERE id=? AND organization_id=?').bind(id, org).first()) fail('RATE_LIMITED', 429);
  return toPublic(await db.prepare('SELECT * FROM search_monitors WHERE id=? AND organization_id=?').bind(id, org).first());
}

export async function listSearchMonitors(db, identity, org) {
  await requireRole(db, identity, org);
  const rows = await db.prepare(`SELECT m.*,
      (SELECT count(*) FROM search_monitor_events e WHERE e.monitor_id=m.id AND e.event_type='new_offer') AS new_offer_count,
      (SELECT count(*) FROM search_monitor_events e WHERE e.monitor_id=m.id AND e.event_type='price_drop') AS price_drop_count
    FROM search_monitors m WHERE m.organization_id=? ORDER BY m.created_at DESC,m.id`).bind(org).all();
  return { items: rows.results.map(toPublic) };
}

export async function listSearchMonitorEvents(db, identity, org, id) {
  await requireRole(db, identity, org);
  const monitor = await db.prepare('SELECT id FROM search_monitors WHERE id=? AND organization_id=?').bind(id, org).first();
  if (!monitor) fail('NOT_FOUND', 404);
  const rows = await db.prepare(`SELECT e.id,e.monitor_id,e.offer_id,e.event_type,e.previous_price_amount,e.new_price_amount,e.observed_at,
      o.marketplace,o.external_id,o.title,o.product_url,o.affiliate_url,o.affiliate_link_status,o.image_url
    FROM search_monitor_events e JOIN offers o ON o.id=e.offer_id
    WHERE e.monitor_id=? AND e.organization_id=? ORDER BY e.observed_at DESC,e.id DESC LIMIT 100`).bind(id, org).all();
  return { items: rows.results };
}

export async function queueSearchMonitorEvent(env, deps, identity, org, monitorId, eventId, input = {}) {
  const db = env.DB;
  await requireRole(db, identity, org, 'write');
  if (typeof input.campaign_id !== 'string' || !input.campaign_id || typeof input.destination_id !== 'string' || !input.destination_id) fail('INVALID_PUBLICATION', 400);
  const event = await db.prepare(`SELECT e.id,e.offer_id,e.new_price_amount,e.observed_at,m.marketplace,o.external_id,o.title
    FROM search_monitor_events e
    JOIN search_monitors m ON m.id=e.monitor_id AND m.organization_id=e.organization_id
    JOIN offers o ON o.id=e.offer_id AND o.organization_id=e.organization_id
    WHERE e.id=? AND e.monitor_id=? AND e.organization_id=?`).bind(eventId, monitorId, org).first();
  if (!event) fail('NOT_FOUND', 404);
  const campaign = await db.prepare('SELECT marketplace,status,destination_id FROM campaigns WHERE id=? AND organization_id=?').bind(input.campaign_id, org).first();
  if (!campaign) fail('NOT_FOUND', 404);
  if (campaign.status !== 'active') fail('CAMPAIGN_NOT_ACTIVE', 409);
  if (campaign.marketplace !== event.marketplace || campaign.destination_id !== input.destination_id) fail('INVALID_DESTINATION', 422);

  const eventAt = parseTs(event.observed_at).getTime();
  const now = deps.now().getTime();
  if (now - eventAt > 24 * HOUR || eventAt > now + 5 * 60_000) fail('OFFER_STALE', 422);

  // Reconsultar o marketplace no clique, identificando o mesmo produto.
  // No Mercado Livre, se a busca por título não retornar o ID exato, não enfileirar.
  const refreshed = event.marketplace === 'shopee'
    ? await runShopeeSearch(env, deps, org, { keyword: null, itemId: event.external_id, page: 1, limit: 1 })
    : event.marketplace === 'mercado_livre'
      ? await runMlSearch(env, deps, org, { keyword: event.title, page: 1, limit: 50 })
      : await runAliExpressSearch(env, deps, org, { keyword: event.title, page: 1, limit: 50 });
  const current = refreshed.items.find((offer) => offer.external_id === event.external_id);
  if (!current) fail('OFFER_NOT_FOUND', 409);
  if (current.price_amount !== event.new_price_amount) fail('OFFER_CHANGED_SINCE_EVENT', 409);

  // A busca persiste dados novos; o job reutiliza a fila normal, que valida link,
  // destino, deduplicação e idade novamente antes de montar a mensagem.
  return createJob(env, deps, identity, org, { campaign_id: input.campaign_id, destination_id: input.destination_id, offer_id: event.offer_id });
}

export async function setSearchMonitorStatus(db, identity, org, id, status, now = new Date()) {
  await requireRole(db, identity, org, 'write');
  if (!['active', 'paused'].includes(status)) fail('INVALID_QUERY', 400);
  const row = await db.prepare('SELECT interval_minutes FROM search_monitors WHERE id=? AND organization_id=?').bind(id, org).first();
  if (!row) fail('NOT_FOUND', 404);
  const next = status === 'active' ? ts(new Date(now.getTime() + row.interval_minutes * 60_000)) : ts(now);
  await db.batch([
    db.prepare('UPDATE search_monitors SET status=?,next_run_at=?,locked_at=NULL WHERE id=? AND organization_id=?').bind(status, next, id, org),
    auditNow(db, org, identity.userId, `search_monitor.${status}`, 'search_monitor', id),
  ]);
  return { id, status };
}

export async function deleteSearchMonitor(db, identity, org, id) {
  await requireRole(db, identity, org, 'write');
  const row = await db.prepare('SELECT id FROM search_monitors WHERE id=? AND organization_id=?').bind(id, org).first();
  if (!row) fail('NOT_FOUND', 404);
  await db.batch([
    db.prepare('DELETE FROM search_monitor_events WHERE monitor_id=? AND organization_id=?').bind(id, org),
    db.prepare('DELETE FROM search_monitor_items WHERE monitor_id=? AND organization_id=?').bind(id, org),
    db.prepare('DELETE FROM search_monitors WHERE id=? AND organization_id=?').bind(id, org),
    auditNow(db, org, identity.userId, 'search_monitor.deleted', 'search_monitor', id),
  ]);
  return { id, deleted: true };
}

async function recordObservations(db, monitor, offers, now) {
  const at = ts(now), statements = [];
  const uniqueOffers = [...new Map(offers.map((offer) => [offer.external_id, offer])).values()];
  for (const offer of uniqueOffers) {
    const previous = await db.prepare('SELECT offer_id,last_price_amount,first_seen_at FROM search_monitor_items WHERE monitor_id=? AND external_id=?').bind(monitor.id, offer.external_id).first();
    statements.push(db.prepare(`INSERT INTO search_monitor_items(monitor_id,organization_id,marketplace,external_id,offer_id,first_seen_at,last_seen_at,last_price_amount)
      VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(monitor_id,external_id) DO UPDATE SET offer_id=excluded.offer_id,last_seen_at=excluded.last_seen_at,last_price_amount=excluded.last_price_amount`)
      .bind(monitor.id, monitor.organization_id, monitor.marketplace, offer.external_id, offer.id, previous?.first_seen_at || at, at, offer.price_amount));
    if (!previous) statements.push(db.prepare(`INSERT INTO search_monitor_events(id,organization_id,monitor_id,offer_id,event_type,previous_price_amount,new_price_amount,observed_at)
      VALUES(?,?,?,?,'new_offer',NULL,?,?)`).bind(crypto.randomUUID(), monitor.organization_id, monitor.id, offer.id, offer.price_amount, at));
    else if (offer.price_amount < previous.last_price_amount) statements.push(db.prepare(`INSERT INTO search_monitor_events(id,organization_id,monitor_id,offer_id,event_type,previous_price_amount,new_price_amount,observed_at)
      VALUES(?,?,?,?,'price_drop',?,?,?)`).bind(crypto.randomUUID(), monitor.organization_id, monitor.id, offer.id, previous.last_price_amount, offer.price_amount, at));
  }
  if (statements.length) await db.batch(statements);
  return uniqueOffers.length;
}

export async function runSearchMonitors(env, deps, limit = MAX_PER_TICK) {
  const db = env.DB, now = deps.now(), nowText = ts(now), staleLock = ts(new Date(now.getTime() - LOCK_TTL_MS));
  const due = await db.prepare(`SELECT m.* FROM search_monitors m JOIN connections c ON c.organization_id=m.organization_id AND c.provider=m.marketplace AND c.status='verified'
    WHERE m.status='active' AND m.next_run_at<=? AND (m.locked_at IS NULL OR m.locked_at<?)
    ORDER BY m.next_run_at,m.id LIMIT ?`).bind(nowText, staleLock, limit).all();
  const results = [];
  for (const monitor of due.results) {
    const claimed = await db.prepare(`UPDATE search_monitors SET locked_at=?,last_run_at=?,last_run_status='running',last_run_error=NULL
      WHERE id=? AND organization_id=? AND status='active' AND next_run_at<=? AND (locked_at IS NULL OR locked_at<?)`)
      .bind(nowText, nowText, monitor.id, monitor.organization_id, nowText, staleLock).run();
    if (!claimed.meta.changes) continue;
    let status = 'ok', error = null, count = 0;
    try {
      const query = { keyword: monitor.keyword, relevanceQuery: monitor.keyword, page: 1, limit: 30, categoryId: monitor.category_id || null, sortType: 1 };
      const found = await (monitor.marketplace === 'shopee' ? runShopeeSearch : monitor.marketplace === 'mercado_livre' ? runMlSearch : runAliExpressSearch)(env, deps, monitor.organization_id, query);
      const filtered = filterOffers(found.items, monitor);
      count = await recordObservations(db, monitor, filtered, now);
    } catch (e) {
      status = 'failed';
      error = e instanceof DomainError ? e.code : 'INTERNAL_ERROR';
    }
    const next = ts(new Date(now.getTime() + monitor.interval_minutes * 60_000));
    await db.batch([
      db.prepare(`UPDATE search_monitors SET next_run_at=?,last_run_status=?,last_run_error=?,locked_at=NULL WHERE id=? AND organization_id=? AND locked_at=?`)
        .bind(next, status, error, monitor.id, monitor.organization_id, nowText),
      auditNow(db, monitor.organization_id, null, `search_monitor.run_${status}`, 'search_monitor', monitor.id),
    ]);
    results.push(status === 'ok' ? { status, count } : { status, error });
  }
  return results;
}

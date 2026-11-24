/** Domínio de campanhas. O chamador DEVE autenticar o usuário de forma independente; `identity` nunca vem do corpo da requisição. */
import { DomainError, fail } from './errors.mjs';
import { requireRole, WRITER, OWNER } from './guards.mjs';
import { auditIfChanged } from './audit.mjs';
export { DomainError };

const text = (value, max) => typeof value === 'string' && value.trim().length >= 2 && value.trim().length <= max ? value.trim() : null;
const price = (v) => (v === undefined || v === null || v === '' ? null : (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e7 ? v : undefined));
function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('INVALID_CAMPAIGN', 400);
  const keywords = typeof input.keywords === 'string' && input.keywords.length <= 150 ? input.keywords.trim() : null;
  const niche = typeof input.niche === 'string' && input.niche.length <= 100 ? input.niche.trim() : null;
  const name = text(input.name, 100);
  const exclude = input.exclude_keywords === undefined ? '' : (typeof input.exclude_keywords === 'string' && input.exclude_keywords.length <= 500 ? input.exclude_keywords.trim() : null);
  const interval = input.interval_minutes === undefined ? 60 : input.interval_minutes;
  const ranking_mode = input.ranking_mode === undefined ? 'best_deal' : input.ranking_mode;
  const min = price(input.min_price), max = price(input.max_price);
  const dest = input.destination_id === undefined || input.destination_id === null ? null : (typeof input.destination_id === 'string' && input.destination_id.length > 0 && input.destination_id.length <= 64 ? input.destination_id : undefined);
  const auto = input.auto_approve === undefined ? false : input.auto_approve;
  if (!name || niche === null || niche.length > 100 || !keywords || keywords.split(',').every(x=>!x.trim()) || exclude === null || !['shopee', 'mercado_livre', 'aliexpress'].includes(input.marketplace) || !['best_deal','lowest_price'].includes(ranking_mode)) fail('INVALID_CAMPAIGN', 400);
  if (!Number.isInteger(interval) || interval < 15 || interval > 1440) fail('INVALID_CAMPAIGN', 400);
  if (min === undefined || max === undefined || dest === undefined || typeof auto !== 'boolean') fail('INVALID_CAMPAIGN', 400);
  if (min !== null && max !== null && min > max) fail('INVALID_CAMPAIGN', 400);
  const category_id = input.category_id == null || input.category_id === '' ? null : input.category_id;
  if (category_id !== null && (typeof category_id !== 'string' || !/^(?:MLB)?\d{1,12}$/.test(category_id))) fail('INVALID_CAMPAIGN', 400);
  const bounded = (v, max) => v == null || v === '' ? null : typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : undefined;
  const min_discount = bounded(input.min_discount, 100), min_commission = bounded(input.min_commission, 1), min_rating = bounded(input.min_rating, 5);
  if ([min_discount,min_commission,min_rating].includes(undefined)) fail('INVALID_CAMPAIGN', 400);
  return { category_id, min_discount, min_commission, min_rating, ranking_mode, name, niche, keywords, marketplace: input.marketplace, interval_minutes: interval, min_price: min, max_price: max, exclude_keywords: exclude, destination_id: dest, auto_approve: auto ? 1 : 0 };
}
const fields = 'id,name,marketplace,niche,keywords,status,interval_minutes,min_price,max_price,exclude_keywords,destination_id,auto_approve,last_run_at,created_at,search_page,category_id,min_discount,min_commission,min_rating,ranking_mode,last_run_status,last_run_error';
const destGuard = '(? IS NULL OR EXISTS (SELECT 1 FROM destinations WHERE id=? AND organization_id=?))';
const getOne = (db, org, id) => db.prepare(`SELECT ${fields} FROM campaigns WHERE organization_id=? AND id=?`).bind(org, id).first();

async function checkDestination(db, org, destId) {
  if (destId === null) return;
  const d = await db.prepare('SELECT id FROM destinations WHERE id=? AND organization_id=?').bind(destId, org).first();
  if (!d) fail('INVALID_DESTINATION', 422);
}
export async function listCampaigns(db, identity, org) {
  await requireRole(db, identity, org);
  const result = await db.prepare(`SELECT ${fields} FROM campaigns WHERE organization_id=? AND EXISTS (SELECT 1 FROM memberships WHERE user_id=? AND organization_id=?) ORDER BY created_at DESC,id LIMIT 100`).bind(org, identity.userId, org).all();
  return result.results;
}
export async function createCampaign(db, identity, org, input) {
  await requireRole(db, identity, org, 'write');
  const d = validate(input);
  if (d.auto_approve) await requireRole(db, identity, org, 'owner');
  await checkDestination(db, org, d.destination_id);
  const id = crypto.randomUUID();
  const result = await db.batch([
    db.prepare(`INSERT INTO campaigns(id,organization_id,name,marketplace,niche,keywords,interval_minutes,min_price,max_price,exclude_keywords,destination_id,auto_approve,category_id,min_discount,min_commission,min_rating,ranking_mode) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${WRITER} AND ${destGuard} AND (? = 0 OR ${OWNER})`)
      .bind(id, org, d.name, d.marketplace, d.niche, d.keywords, d.interval_minutes, d.min_price, d.max_price, d.exclude_keywords, d.destination_id, d.auto_approve, d.category_id, d.min_discount, d.min_commission, d.min_rating, d.ranking_mode, identity.userId, org, d.destination_id, d.destination_id, org, d.auto_approve, identity.userId, org),
    auditIfChanged(db, org, identity.userId, 'campaign.created', 'campaign', id),
  ]);
  if (!result[0].meta.changes) fail('FORBIDDEN', 403);
  return getOne(db, org, id);
}
/** Edição retorna campanhas ativas ao rascunho: toda mudança exige nova ativação explícita. */
export async function updateCampaign(db, identity, org, id, input) {
  await requireRole(db, identity, org, 'write');
  const d = validate(input);
  if (d.auto_approve) await requireRole(db, identity, org, 'owner');
  await checkDestination(db, org, d.destination_id);
  const results = await db.batch([
    db.prepare(`UPDATE campaigns SET name=?,marketplace=?,niche=?,keywords=?,interval_minutes=?,min_price=?,max_price=?,exclude_keywords=?,destination_id=?,auto_approve=?,category_id=?,min_discount=?,min_commission=?,min_rating=?,ranking_mode=?,search_page=1,last_run_error=NULL,status=CASE WHEN status='active' THEN 'draft' ELSE status END WHERE organization_id=? AND id=? AND ${WRITER} AND ${destGuard} AND (? = 0 OR ${OWNER})`)
      .bind(d.name, d.marketplace, d.niche, d.keywords, d.interval_minutes, d.min_price, d.max_price, d.exclude_keywords, d.destination_id, d.auto_approve, d.category_id, d.min_discount, d.min_commission, d.min_rating, d.ranking_mode, org, id, identity.userId, org, d.destination_id, d.destination_id, org, d.auto_approve, identity.userId, org),
    auditIfChanged(db, org, identity.userId, 'campaign.updated', 'campaign', id),
  ]);
  if (!results[0].meta.changes) fail('NOT_FOUND', 404);
  return getOne(db, org, id);
}
async function transition(db, identity, org, id, sql, binds, action) {
  await requireRole(db, identity, org, 'write');
  await db.batch([db.prepare(sql).bind(...binds), auditIfChanged(db, org, identity.userId, action, 'campaign', id)]);
  await requireRole(db, identity, org, 'write');
  const campaign = await getOne(db, org, id);
  if (!campaign) fail('NOT_FOUND', 404);
  return campaign;
}
export const pauseCampaign = (db, identity, org, id) =>
  transition(db, identity, org, id, `UPDATE campaigns SET status='paused' WHERE organization_id=? AND id=? AND status != 'paused' AND ${WRITER}`, [org, id, identity.userId, org], 'campaign.paused');
/** Retoma como rascunho: a reativação é explícita (activateCampaign). */
export const resumeCampaign = (db, identity, org, id) =>
  transition(db, identity, org, id, `UPDATE campaigns SET status='draft' WHERE organization_id=? AND id=? AND status='paused' AND ${WRITER}`, [org, id, identity.userId, org], 'campaign.resumed_to_draft');

export async function activateCampaign(db, identity, org, id) {
  await requireRole(db, identity, org, 'write');
  const before = await getOne(db, org, id);
  if (!before) fail('NOT_FOUND', 404);
  const sql = `UPDATE campaigns SET status='active' WHERE organization_id=? AND id=? AND status='draft' AND marketplace IN ('shopee','mercado_livre','aliexpress') AND destination_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM destinations d WHERE d.id=campaigns.destination_id AND d.organization_id=campaigns.organization_id AND d.enabled=1 AND d.verified_at IS NOT NULL)
    AND EXISTS (SELECT 1 FROM connections c WHERE c.organization_id=campaigns.organization_id AND c.provider=campaigns.marketplace AND c.status='verified') AND ${WRITER}`;
  const r = await db.batch([db.prepare(sql).bind(org, id, identity.userId, org), auditIfChanged(db, org, identity.userId, 'campaign.activated', 'campaign', id)]);
  if (r[0].meta.changes) return getOne(db, org, id);
  if (before.status !== 'draft') fail('INVALID_STATE', 409);
  if (!['shopee','mercado_livre','aliexpress'].includes(before.marketplace)) fail('UNSUPPORTED_MARKETPLACE', 422);
  const dest = before.destination_id && await db.prepare('SELECT enabled,verified_at FROM destinations WHERE id=? AND organization_id=?').bind(before.destination_id, org).first();
  if (!dest || !dest.enabled || !dest.verified_at) fail('DESTINATION_NOT_READY', 422);
  const conn = await db.prepare("SELECT status FROM connections WHERE organization_id=? AND provider=?").bind(org,before.marketplace).first();
  if (!conn || conn.status !== 'verified') fail('CONNECTION_NOT_READY', 424);
  fail('FORBIDDEN', 403);
}


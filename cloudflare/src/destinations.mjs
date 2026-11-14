import { fail, isUniqueViolation, DomainError } from './errors.mjs';
import { requireRole, OWNER } from './guards.mjs';
import { auditIfChanged, auditNow } from './audit.mjs';
import { getCredentials } from './connections.mjs';
import { verifyDestination, sendMessage, TelegramError } from './adapters/telegram.mjs';
import { ts } from './time.mjs';

const fields = 'id,channel,external_id,title,verified_at,enabled,min_interval_minutes,daily_limit,last_error,created_at';
const getOne = (db, org, id) => db.prepare(`SELECT ${fields} FROM destinations WHERE organization_id=? AND id=?`).bind(org, id).first();
const asDomain = (e) => (e instanceof TelegramError ? new DomainError(e.code === 'UNAUTHORIZED' ? 'PROVIDER_UNAUTHORIZED' : e.code, e.code === 'UNKNOWN_DELIVERY' ? 502 : 422) : e);

export async function listDestinations(db, identity, org) {
  await requireRole(db, identity, org);
  return (await db.prepare(`SELECT ${fields} FROM destinations WHERE organization_id=? ORDER BY created_at DESC,id LIMIT 100`).bind(org).all()).results;
}
export async function addDestination(env, deps, identity, org, input) {
  await requireRole(env.DB, identity, org, 'owner');
  const chat = input && input.channel === 'telegram' && typeof input.chat === 'string' ? input.chat.trim() : '';
  if (!/^(@[A-Za-z][A-Za-z0-9_]{4,31}|-?\d{5,20})$/.test(chat)) fail('INVALID_DESTINATION', 400);
  const { bot_token } = await getCredentials(env, org, 'telegram');
  let info;
  try { info = await verifyDestination(env, deps, bot_token, chat); } catch (e) { throw asDomain(e); }
  const id = crypto.randomUUID();
  try {
    const r = await env.DB.batch([
      env.DB.prepare(`INSERT INTO destinations(id,organization_id,channel,external_id,title,verified_at,enabled) SELECT ?,?,'telegram',?,?,?,0 WHERE ${OWNER}`).bind(id, org, info.chatId, info.title, ts(deps.now()), identity.userId, org),
      auditIfChanged(env.DB, org, identity.userId, 'destination.added', 'destination', id),
    ]);
    if (!r[0].meta.changes) fail('FORBIDDEN', 403);
  } catch (e) { if (isUniqueViolation(e)) fail('DESTINATION_EXISTS', 409); throw e; }
  return getOne(env.DB, org, id);
}
/** Reverifica permissões; se falhar, desabilita o destino. */
export async function reverifyDestination(env, deps, identity, org, id) {
  await requireRole(env.DB, identity, org, 'owner');
  const d = await getOne(env.DB, org, id);
  if (!d) fail('NOT_FOUND', 404);
  const { bot_token } = await getCredentials(env, org, 'telegram');
  try {
    await verifyDestination(env, deps, bot_token, d.external_id);
    await env.DB.batch([env.DB.prepare('UPDATE destinations SET verified_at=?,last_error=NULL WHERE organization_id=? AND id=?').bind(ts(deps.now()), org, id), auditIfChanged(env.DB, org, identity.userId, 'destination.reverified', 'destination', id)]);
  } catch (e) {
    const code = String((e && e.code) || 'PROVIDER_FAILURE').slice(0, 60);
    await env.DB.batch([env.DB.prepare('UPDATE destinations SET enabled=0,verified_at=NULL,last_error=? WHERE organization_id=? AND id=?').bind(code, org, id), auditIfChanged(env.DB, org, identity.userId, 'destination.verification_failed', 'destination', id)]);
  }
  return getOne(env.DB, org, id);
}
export async function updateDestination(db, identity, org, id, input) {
  await requireRole(db, identity, org, 'owner');
  const i = input || {};
  const enabled = i.enabled === undefined ? null : (typeof i.enabled === 'boolean' ? (i.enabled ? 1 : 0) : undefined);
  const gap = i.min_interval_minutes === undefined ? null : (Number.isInteger(i.min_interval_minutes) && i.min_interval_minutes >= 5 && i.min_interval_minutes <= 1440 ? i.min_interval_minutes : undefined);
  const daily = i.daily_limit === undefined ? null : (Number.isInteger(i.daily_limit) && i.daily_limit >= 1 && i.daily_limit <= 200 ? i.daily_limit : undefined);
  if (enabled === undefined || gap === undefined || daily === undefined || (enabled === null && gap === null && daily === null)) fail('INVALID_DESTINATION_UPDATE', 400);
  const r = await db.batch([
    db.prepare(`UPDATE destinations SET enabled=COALESCE(?,enabled),min_interval_minutes=COALESCE(?,min_interval_minutes),daily_limit=COALESCE(?,daily_limit),last_error=CASE WHEN ?=1 THEN NULL ELSE last_error END WHERE organization_id=? AND id=? AND (? IS NOT 1 OR verified_at IS NOT NULL) AND ${OWNER}`)
      .bind(enabled, gap, daily, enabled, org, id, enabled, identity.userId, org),
    auditIfChanged(db, org, identity.userId, enabled === 0 ? 'destination.disabled' : enabled === 1 ? 'destination.enabled' : 'destination.limits_updated', 'destination', id),
  ]);
  if (!r[0].meta.changes) { if (!(await getOne(db, org, id))) fail('NOT_FOUND', 404); fail('DESTINATION_NOT_VERIFIED', 409); }
  return getOne(db, org, id);
}
export async function testDestination(env, deps, identity, org, id) {
  await requireRole(env.DB, identity, org, 'write');
  const d = await getOne(env.DB, org, id);
  if (!d) fail('NOT_FOUND', 404);
  if (!d.verified_at) fail('DESTINATION_NOT_VERIFIED', 409);
  const { bot_token } = await getCredentials(env, org, 'telegram');
  try { await sendMessage(env, deps, bot_token, d.external_id, '✅ Teste de conexão do OfertaFiliado. Nenhuma ação necessária.'); }
  catch (e) { await env.DB.batch([auditNow(env.DB, org, identity.userId, 'destination.test_failed', 'destination', id)]); throw asDomain(e); }
  await env.DB.batch([auditNow(env.DB, org, identity.userId, 'destination.test_sent', 'destination', id)]);
  return { sent: true };
}

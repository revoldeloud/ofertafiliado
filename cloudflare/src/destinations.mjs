import { whatsappSession } from './whatsapp.mjs';
import { fail, isUniqueViolation, DomainError } from './errors.mjs';
import { requireRole, OWNER, WRITER } from './guards.mjs';
import { auditIfChanged, auditNow } from './audit.mjs';
import { getCredentials } from './connections.mjs';
import { verifyDestination, sendMessage, TelegramError } from './adapters/telegram.mjs';
import { ts, addMs, DAY } from './time.mjs';

const fields = 'id,channel,external_id,title,verified_at,enabled,min_interval_minutes,daily_limit,last_error,created_at';
const getOne = (db, org, id) => db.prepare(`SELECT ${fields} FROM destinations WHERE organization_id=? AND id=?`).bind(org, id).first();
const asDomain = (e) => (e instanceof TelegramError ? new DomainError(e.code === 'UNAUTHORIZED' ? 'PROVIDER_UNAUTHORIZED' : e.code, e.code === 'UNKNOWN_DELIVERY' ? 502 : 422) : e);

export async function listDestinations(db, identity, org) {
  await requireRole(db, identity, org);
  return (await db.prepare(`SELECT ${fields} FROM destinations WHERE organization_id=? ORDER BY created_at DESC,id LIMIT 100`).bind(org).all()).results;
}
export async function addDestination(env, deps, identity, org, input) {
  await requireRole(env.DB, identity, org, 'owner');
  const channel = input?.channel;
  if (channel === 'whatsapp' && input.authorized !== true) fail('DESTINATION_CONSENT_REQUIRED', 400);
  const chat = input && ['telegram','whatsapp'].includes(input.channel) && typeof input.chat === 'string' ? input.chat.trim() : '';
  if (!(channel === 'whatsapp' ? /^\d{5,30}(?:-\d{5,20})?@g\.us$/ : /^(@[A-Za-z][A-Za-z0-9_]{4,31}|-?\d{5,20})$/).test(chat)) fail('INVALID_DESTINATION', 400);
  const creds = channel === 'whatsapp' ? null : await getCredentials(env, org, 'telegram');
  let info;
  try { info = channel === 'whatsapp' ? await verifyWhatsAppGroup(env,org,chat) : await verifyDestination(env, deps, creds.bot_token, chat); } catch (e) { throw asDomain(e); }
  const id = crypto.randomUUID();
  try {
    const r = await env.DB.batch([
      env.DB.prepare(`INSERT INTO destinations(id,organization_id,channel,external_id,title,verified_at,enabled) SELECT ?,?,?,?,?,?,0 WHERE ${OWNER}`).bind(id, org, channel, info.chatId, info.title, ts(deps.now()), identity.userId, org),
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
  const channel = d.channel;
  const creds = channel === 'whatsapp' ? null : await getCredentials(env, org, 'telegram');
  try {
    if (channel === 'whatsapp') await verifyWhatsAppGroup(env,org,d.external_id);
    else await verifyDestination(env, deps, creds.bot_token, d.external_id);
    await env.DB.batch([env.DB.prepare(`UPDATE destinations SET verified_at=?,last_error=NULL WHERE organization_id=? AND id=? AND ${OWNER}`).bind(ts(deps.now()), org, id, identity.userId, org), auditIfChanged(env.DB, org, identity.userId, 'destination.reverified', 'destination', id)]);
  } catch (e) {
    const code = String((e && e.code) || 'PROVIDER_FAILURE').slice(0, 60);
    await env.DB.batch([env.DB.prepare(`UPDATE destinations SET enabled=0,verified_at=NULL,last_error=? WHERE organization_id=? AND id=? AND ${OWNER}`).bind(code, org, id, identity.userId, org), auditIfChanged(env.DB, org, identity.userId, 'destination.verification_failed', 'destination', id)]);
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
  const settings = await env.DB.prepare('SELECT publishing_enabled FROM organizations WHERE id=?').bind(org).first();
  if (!settings?.publishing_enabled) fail('PUBLISHING_PAUSED', 409);
  const channel = d.channel;
  const creds = channel === 'whatsapp' ? null : await getCredentials(env, org, 'telegram');
  const now = ts(deps.now()), since = ts(addMs(deps.now(), -DAY));
  // Reserva auditada atomicamente: testes e jobs disputam o mesmo intervalo/quota.
  const claim = await env.DB.prepare(`INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id,created_at)
    SELECT ?,?,?, 'destination.test_claimed','destination',d.id,? FROM destinations d
    JOIN organizations o ON o.id=d.organization_id AND o.publishing_enabled=1
    WHERE d.id=? AND d.organization_id=? AND d.verified_at IS NOT NULL AND ${WRITER}
    AND EXISTS (SELECT 1 FROM connections k WHERE k.organization_id=d.organization_id AND k.provider=CASE WHEN d.channel='whatsapp' THEN 'whatsapp_cloudflare' ELSE 'telegram' END AND k.status='verified')
    AND NOT EXISTS (SELECT 1 FROM publication_jobs p WHERE p.destination_id=d.id AND (p.status='running' OR ((p.status='sent' OR (p.status='failed' AND p.last_error='UNKNOWN_DELIVERY')) AND COALESCE(p.sent_at,p.claimed_at)>datetime(?,'-'||d.min_interval_minutes||' minutes'))))
    AND NOT EXISTS (SELECT 1 FROM audit_events a WHERE a.organization_id=d.organization_id AND a.resource_type='destination' AND a.resource_id=d.id AND a.action IN ('destination.test_claimed','destination.test_sent') AND a.created_at>datetime(?,'-'||d.min_interval_minutes||' minutes'))
    AND ((SELECT count(*) FROM publication_jobs p WHERE p.destination_id=d.id AND (p.status='sent' OR (p.status='failed' AND p.last_error='UNKNOWN_DELIVERY')) AND COALESCE(p.sent_at,p.claimed_at)>?)
      + (SELECT count(*) FROM audit_events a WHERE a.organization_id=d.organization_id AND a.resource_type='destination' AND a.resource_id=d.id AND a.action='destination.test_claimed' AND a.created_at>?)) < d.daily_limit`)
    .bind(crypto.randomUUID(), org, identity.userId, now, id, org, identity.userId, org, now, now, since, since).run();
  if (!claim.meta.changes) {
    await requireRole(env.DB, identity, org, 'write');
    fail('DESTINATION_TEST_BLOCKED', 429);
  }
  try { const message = '✅ Teste de conexão do OfertaFiliado. Nenhuma ação necessária.'; if (channel === 'whatsapp') await whatsappSession(env,org,'/send','POST',{jid:d.external_id,text:message}); else await sendMessage(env, deps, creds.bot_token, d.external_id, message); }
  catch (e) { await env.DB.batch([auditNow(env.DB, org, identity.userId, 'destination.test_failed', 'destination', id)]); throw asDomain(e); }
  await env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id,created_at) VALUES(?,?,?,'destination.test_sent','destination',?,?)").bind(crypto.randomUUID(), org, identity.userId, id, ts(deps.now())).run();
  return { sent: true };
}

async function verifyWhatsAppGroup(env,org,id) {
  const groups=await whatsappSession(env,org,'/groups');
  const group=Array.isArray(groups) ? groups.find(g=>g.id===id) : null;
  if(!group) fail('DESTINATION_REJECTED',422);
  return {chatId:group.id,title:String(group.title||group.id).slice(0,150)};
}


import { fail, isUniqueViolation } from './errors.mjs';
import { requireRole, WRITER } from './guards.mjs';
import { auditIfChanged } from './audit.mjs';
import { ts, parseTs, addMs, DAY, HOUR, MINUTE } from './time.mjs';
import { isAllowedUrl, linkKindFor } from './urls.mjs';
import { renderMessage, whatsappText } from './template.mjs';
import { priceHistoryColumns } from './offers.mjs';

export const DEDUPE_WINDOW_MS = 7 * DAY;
export const MAX_OFFER_AGE_MS = 24 * HOUR;
const ACTIVE = "('pending_approval','approved','running','sent')";
const sha256hex = async (s) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, '0')).join('');
const JOB_COLS = 'j.id,j.campaign_id,j.destination_id,j.offer_id,j.status,j.scheduled_for,j.message_text,j.image_url,j.attempt_count,j.last_error,j.approved_by,j.approved_at,j.sent_at,j.next_attempt_at,j.created_at,o.title AS offer_title,o.price_amount AS offer_price,c.name AS campaign_name';
const JOIN = 'FROM publication_jobs j JOIN offers o ON o.id=j.offer_id JOIN campaigns c ON c.id=j.campaign_id';

export async function isDuplicate(db, org, destinationId, offerId, now) {
  const row = await db.prepare(`SELECT 1 AS n FROM publication_jobs WHERE organization_id=? AND destination_id=? AND offer_id=? AND (status IN ${ACTIVE} OR (status='failed' AND last_error='UNKNOWN_DELIVERY')) AND created_at>? LIMIT 1`).bind(org, destinationId, offerId, ts(addMs(now, -DEDUPE_WINDOW_MS))).first();
  return Boolean(row);
}
/** Cria um job. Usuário: papel verificado no SQL. Sistema (agendador): actorId=null. Aprovação automática só se solicitada. */
export async function queueJob(env, deps, { org, campaignId, destinationId, offerId, scheduledFor = null, actorId = null, approved = false }) {
  const db = env.DB, now = deps.now();
  const campaign = await db.prepare('SELECT id,status FROM campaigns WHERE id=? AND organization_id=?').bind(campaignId, org).first();
  if (!campaign) fail('NOT_FOUND', 404);
  if (campaign.status === 'paused') fail('CAMPAIGN_PAUSED', 409);
  const dest = await db.prepare('SELECT enabled,verified_at,channel FROM destinations WHERE id=? AND organization_id=?').bind(destinationId, org).first();
  if (!dest) fail('NOT_FOUND', 404);
  if (!dest.verified_at) fail('DESTINATION_NOT_VERIFIED', 409);
  if (!dest.enabled) fail('DESTINATION_DISABLED', 409);
  const offer = await db.prepare(`SELECT offers.*, ${priceHistoryColumns} FROM offers WHERE offers.id=? AND offers.organization_id=?`).bind(offerId, org).first();
  if (!offer) fail('NOT_FOUND', 404);
  const kind = linkKindFor(offer.marketplace);
  if (!['source_provided','user_authorized'].includes(offer.affiliate_link_status) || !kind || !isAllowedUrl(offer.affiliate_url, kind)) fail('LINK_NOT_VERIFIED', 422);
  if (offer.price_amount == null) fail('OFFER_INCOMPLETE', 422);
  if (now.getTime() - parseTs(offer.fetched_at).getTime() > MAX_OFFER_AGE_MS) fail('OFFER_STALE', 422);
  if (await isDuplicate(db, org, destinationId, offerId, now)) fail('DUPLICATE', 409);
  if (scheduledFor && (scheduledFor.getTime() < now.getTime() - MINUTE || scheduledFor.getTime() > now.getTime() + 30 * DAY)) fail('INVALID_SCHEDULE', 400);

  const id = crypto.randomUUID();
  // A chave inclui quantos jobs anteriores (cancelados/falhos) existem para o mesmo trio: recriar é permitido, criar em paralelo colide.
  const prior = await db.prepare('SELECT count(*) AS n FROM publication_jobs WHERE organization_id=? AND campaign_id=? AND destination_id=? AND offer_id=?').bind(org, campaignId, destinationId, offerId).first();
  const key = await sha256hex(`${org}|${campaignId}|${destinationId}|${offerId}|${prior.n}`);
  const imageKind = offer.marketplace === 'mercado_livre' ? 'ml_image' : offer.marketplace === 'aliexpress' ? 'ae_image' : 'shopee_image';\n  const image = isAllowedUrl(offer.image_url, imageKind) ? offer.image_url : null;
  const template = await db.prepare('SELECT body FROM message_templates WHERE organization_id=?').bind(org).first();
  const rendered = renderMessage(offer, template?.body);
  const message = dest.channel === 'whatsapp' ? whatsappText(rendered) : rendered;
  if (message.length > 4000) fail('MESSAGE_TOO_LONG',422);
  const guard = actorId ? `${WRITER}` : '1=1';
  const guardBinds = actorId ? [actorId, org] : [];
  const status = approved ? 'approved' : 'pending_approval';
  try {
    const r = await db.batch([
      db.prepare(`INSERT INTO publication_jobs(id,organization_id,campaign_id,destination_id,offer_id,status,idempotency_key,scheduled_for,message_text,image_url,offer_fetched_at,approved_by,approved_at)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${guard}
        AND EXISTS (SELECT 1 FROM campaigns WHERE id=? AND organization_id=? AND status!='paused')
        AND EXISTS (SELECT 1 FROM destinations WHERE id=? AND organization_id=? AND enabled=1 AND verified_at IS NOT NULL)
        AND NOT EXISTS (SELECT 1 FROM publication_jobs WHERE organization_id=? AND destination_id=? AND offer_id=? AND (status IN ${ACTIVE} OR (status='failed' AND last_error='UNKNOWN_DELIVERY')) AND created_at>?)`)
        .bind(id, org, campaignId, destinationId, offerId, status, key, scheduledFor ? ts(scheduledFor) : null, message, image, offer.fetched_at, approved ? (actorId ?? 'system') : null, approved ? ts(now) : null, ...guardBinds, campaignId, org, destinationId, org, org, destinationId, offerId, ts(addMs(now, -DEDUPE_WINDOW_MS))),
      auditIfChanged(db, org, actorId, approved ? 'publication.queued_approved' : 'publication.queued', 'publication_job', id),
    ]);
    if (!r[0].meta.changes) {
      if (await isDuplicate(db, org, destinationId, offerId, now)) fail('DUPLICATE', 409);
      fail('CONFLICT', 409);
    }
  } catch (e) { if (isUniqueViolation(e)) fail('DUPLICATE', 409); throw e; }
  return getJob(db, org, id);
}
export async function createJob(env, deps, identity, org, input) {
  await requireRole(env.DB, identity, org, 'write');
  const i = input || {};
  for (const k of ['campaign_id', 'destination_id', 'offer_id']) if (typeof i[k] !== 'string' || !i[k] || i[k].length > 64) fail('INVALID_PUBLICATION', 400);
  let scheduledFor = null;
  if (i.scheduled_for !== undefined && i.scheduled_for !== null) {
    scheduledFor = new Date(i.scheduled_for);
    if (typeof i.scheduled_for !== 'string' || Number.isNaN(scheduledFor.getTime())) fail('INVALID_SCHEDULE', 400);
  }
  return queueJob(env, deps, { org, campaignId: i.campaign_id, destinationId: i.destination_id, offerId: i.offer_id, scheduledFor, actorId: identity.userId });
}
export const getJob = (db, org, id) => db.prepare(`SELECT ${JOB_COLS} ${JOIN} WHERE j.organization_id=? AND j.id=?`).bind(org, id).first();
export async function listJobs(db, identity, org, status) {
  await requireRole(db, identity, org);
  const ok = ['pending_approval', 'approved', 'running', 'sent', 'failed', 'cancelled'];
  if (status && !ok.includes(status)) fail('INVALID_FILTER', 400);
  const sql = `SELECT ${JOB_COLS} ${JOIN} WHERE j.organization_id=? ${status ? 'AND j.status=?' : ''} ORDER BY j.created_at DESC,j.id LIMIT 100`;
  return (await db.prepare(sql).bind(...(status ? [org, status] : [org])).all()).results;
}
async function diagnose(db, org, id, expectedStatus) {
  const job = await getJob(db, org, id);
  if (!job) fail('NOT_FOUND', 404);
  if (job.status !== expectedStatus) fail('INVALID_STATE', 409);
  const c = await db.prepare('SELECT status FROM campaigns WHERE id=? AND organization_id=?').bind(job.campaign_id, org).first();
  if (c && c.status === 'paused') fail('CAMPAIGN_PAUSED', 409);
  fail('FORBIDDEN', 403);
}
export async function approveJob(db, identity, org, id, now) {
  await requireRole(db, identity, org, 'write');
  const r = await db.batch([
    db.prepare(`UPDATE publication_jobs SET status='approved',approved_by=?,approved_at=? WHERE organization_id=? AND id=? AND status='pending_approval' AND EXISTS (SELECT 1 FROM campaigns c WHERE c.id=publication_jobs.campaign_id AND c.status!='paused') AND ${WRITER}`).bind(identity.userId, ts(now), org, id, identity.userId, org),
    auditIfChanged(db, org, identity.userId, 'publication.approved', 'publication_job', id),
  ]);
  if (!r[0].meta.changes) await diagnose(db, org, id, 'pending_approval');
  return getJob(db, org, id);
}
export async function cancelJob(db, identity, org, id) {
  await requireRole(db, identity, org, 'write');
  const r = await db.batch([
    db.prepare(`UPDATE publication_jobs SET status='cancelled' WHERE organization_id=? AND id=? AND status IN ('pending_approval','approved') AND ${WRITER}`).bind(org, id, identity.userId, org),
    auditIfChanged(db, org, identity.userId, 'publication.cancelled', 'publication_job', id),
  ]);
  if (!r[0].meta.changes) {
    const job = await getJob(db, org, id);
    if (!job) fail('NOT_FOUND', 404);
    fail('INVALID_STATE', 409);
  }
  return getJob(db, org, id);
}
/** Reprocessa um job com falha. Após entrega incerta exige confirmação explícita do risco de duplicidade. */
export async function retryJob(db, identity, org, id, input) {
  await requireRole(db, identity, org, 'write');
  const job = await getJob(db, org, id);
  if (!job) fail('NOT_FOUND', 404);
  if (job.status !== 'failed') fail('INVALID_STATE', 409);
  if (job.last_error === 'OFFER_STALE') fail('OFFER_STALE', 409);
  if (job.last_error === 'UNKNOWN_DELIVERY' && !(input && input.confirm_duplicate_risk === true)) fail('CONFIRMATION_REQUIRED', 409);
  const r = await db.batch([
    db.prepare(`UPDATE publication_jobs SET status='approved',next_attempt_at=NULL,attempt_count=0,last_error=NULL WHERE organization_id=? AND id=? AND status='failed' AND EXISTS (SELECT 1 FROM campaigns c WHERE c.id=publication_jobs.campaign_id AND c.status!='paused') AND ${WRITER}`).bind(org, id, identity.userId, org),
    auditIfChanged(db, org, identity.userId, 'publication.retry_requested', 'publication_job', id),
  ]);
  if (!r[0].meta.changes) await diagnose(db, org, id, 'failed');
  return getJob(db, org, id);
}


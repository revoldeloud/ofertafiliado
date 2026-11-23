import { whatsappSession } from './whatsapp.mjs';
import { getCredentials, markConnectionError } from './connections.mjs';
import { sendMessage, sendPhoto, TelegramError } from './adapters/telegram.mjs';
import { ts, parseTs, addMs, MINUTE, HOUR, DAY } from './time.mjs';
import { MAX_OFFER_AGE_MS } from './publications.mjs';

export const MAX_ATTEMPTS = 4;
const backoff = (attempt, random) => Math.min(2 ** attempt * MINUTE, HOUR) * (0.8 + 0.4 * random());
const PRE_SEND_REJECTIONS = new Set(['INVALID_MESSAGE','INVALID_IMAGE_URL','IMAGE_UNAVAILABLE','IMAGE_TOO_LARGE','WHATSAPP_DISCONNECTED','WHATSAPP_NOT_CONFIGURED']);
export function classifyFailure(error, requestEmitted) {
  if (error instanceof TelegramError || error?.info) return error.info;
  const rejectedBeforeSend = PRE_SEND_REJECTIONS.has(error?.code);
  const definite = !requestEmitted || rejectedBeforeSend;
  return { code: definite ? String(error?.code || 'INTERNAL_ERROR').slice(0, 60) : 'UNKNOWN_DELIVERY', retryable: false, definite };
}
const evt = (db, org, action, jobId) => db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,NULL,?,'publication_job',? WHERE changes()>0").bind(crypto.randomUUID(), org, action, jobId);

/** Claim atômico: só um executor muda approved→running, e somente se pausa/destino/limites permitirem. */
async function claim(db, job, now) {
  const r = await db.prepare(`UPDATE publication_jobs SET status='running',claimed_at=?,attempt_count=attempt_count+1
    WHERE id=? AND organization_id=? AND status='approved'
    AND EXISTS (SELECT 1 FROM organizations o WHERE o.id=publication_jobs.organization_id AND o.publishing_enabled=1)
    AND EXISTS (SELECT 1 FROM campaigns c WHERE c.id=publication_jobs.campaign_id AND c.status!='paused')
    AND EXISTS (SELECT 1 FROM destinations d WHERE d.id=publication_jobs.destination_id AND d.enabled=1 AND d.verified_at IS NOT NULL)
    AND EXISTS (SELECT 1 FROM connections k WHERE k.organization_id=publication_jobs.organization_id AND k.provider=(SELECT CASE WHEN channel='whatsapp' THEN 'whatsapp_cloudflare' ELSE 'telegram' END FROM destinations WHERE id=publication_jobs.destination_id) AND k.status='verified')
    AND NOT EXISTS (SELECT 1 FROM publication_jobs p WHERE p.destination_id=publication_jobs.destination_id AND p.id!=publication_jobs.id AND (p.status='running' OR ((p.status='sent' OR (p.status='failed' AND p.last_error='UNKNOWN_DELIVERY')) AND COALESCE(p.sent_at,p.claimed_at)>?)))
    AND NOT EXISTS (SELECT 1 FROM audit_events a WHERE a.organization_id=publication_jobs.organization_id AND a.resource_type='destination' AND a.resource_id=publication_jobs.destination_id AND a.action IN ('destination.test_claimed','destination.test_sent') AND a.created_at>?)
    AND ((SELECT count(*) FROM publication_jobs p WHERE p.destination_id=publication_jobs.destination_id AND (p.status='sent' OR (p.status='failed' AND p.last_error='UNKNOWN_DELIVERY')) AND COALESCE(p.sent_at,p.claimed_at)>?)
      + (SELECT count(*) FROM audit_events a WHERE a.organization_id=publication_jobs.organization_id AND a.resource_type='destination' AND a.resource_id=publication_jobs.destination_id AND a.action='destination.test_claimed' AND a.created_at>?)) < ?`)
    .bind(ts(now), job.id, job.organization_id, ts(addMs(now, -job.min_interval_minutes * MINUTE)), ts(addMs(now, -job.min_interval_minutes * MINUTE)), ts(addMs(now, -DAY)), ts(addMs(now, -DAY)), job.daily_limit).run();
  return r.meta.changes === 1;
}
/** Quando o claim falha: adia (limite de taxa) ou deixa parado (pausa/desativado). */
async function explainNoClaim(db, job, now) {
  const last = await db.prepare(`SELECT max(t) AS t FROM (
    SELECT COALESCE(sent_at,claimed_at) AS t FROM publication_jobs WHERE destination_id=? AND (status='sent' OR (status='failed' AND last_error='UNKNOWN_DELIVERY'))
    UNION ALL SELECT created_at AS t FROM audit_events WHERE organization_id=? AND resource_type='destination' AND resource_id=? AND action IN ('destination.test_claimed','destination.test_sent'))`).bind(job.destination_id, job.organization_id, job.destination_id).first();
  const day = await db.prepare(`SELECT
    (SELECT count(*) FROM publication_jobs WHERE destination_id=? AND (status='sent' OR (status='failed' AND last_error='UNKNOWN_DELIVERY')) AND COALESCE(sent_at,claimed_at)>?)
    + (SELECT count(*) FROM audit_events WHERE organization_id=? AND resource_type='destination' AND resource_id=? AND action='destination.test_claimed' AND created_at>?) AS n`).bind(job.destination_id, ts(addMs(now, -DAY)), job.organization_id, job.destination_id, ts(addMs(now, -DAY))).first();
  let next = null;
  if (last && last.t && parseTs(last.t).getTime() + job.min_interval_minutes * MINUTE > now.getTime()) next = addMs(parseTs(last.t), job.min_interval_minutes * MINUTE);
  else if (day.n >= job.daily_limit) next = addMs(now, 15 * MINUTE);
  if (!next) return 'blocked';
  await db.prepare("UPDATE publication_jobs SET next_attempt_at=? WHERE id=? AND status='approved'").bind(ts(next), job.id).run();
  return 'deferred';
}
async function finish(db, job, now, status, { messageId, code, next }) {
  const stmts = [];
  if (status === 'sent') {
    stmts.push(db.prepare("UPDATE publication_jobs SET status='sent',sent_at=?,last_error=NULL,next_attempt_at=NULL WHERE id=? AND status='running'").bind(ts(now), job.id));
  } else if (status === 'retry') {
    stmts.push(db.prepare("UPDATE publication_jobs SET status='approved',next_attempt_at=?,last_error=? WHERE id=? AND status='running'").bind(ts(next), code, job.id));
  } else {
    stmts.push(db.prepare("UPDATE publication_jobs SET status='failed',last_error=?,next_attempt_at=NULL WHERE id=? AND status='running'").bind(code, job.id));
  }
  stmts.push(db.prepare("INSERT INTO publication_attempts(id,organization_id,job_id,status,provider_message_id,error_code) SELECT ?,?,?,?,?,? WHERE changes()>0").bind(crypto.randomUUID(), job.organization_id, job.id, status, messageId ?? null, code ?? null));
  stmts.push(db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,NULL,?,'publication_job',? WHERE changes()>0").bind(crypto.randomUUID(), job.organization_id, `publication.${status === 'retry' ? 'retry_scheduled' : status}`, job.id));
  if (code === 'DESTINATION_REJECTED') stmts.push(db.prepare("UPDATE destinations SET enabled=0,last_error='DESTINATION_REJECTED' WHERE id=? AND organization_id=?").bind(job.destination_id, job.organization_id));
  if (code === 'UNAUTHORIZED') stmts.push(markConnectionError(db, job.organization_id, job.channel === 'whatsapp' ? 'whatsapp_cloudflare' : 'telegram', 'UNAUTHORIZED'));
  await db.batch(stmts);
}
async function send(env, deps, token, job) {
  if (job.image_url && job.message_text.replace(/<[^>]+>/g,'').length <= 1024) {
    try { return await sendPhoto(env, deps, token, job.external_id, job.image_url, job.message_text); }
    catch (e) { if (!(e instanceof TelegramError) || e.code !== 'BAD_IMAGE') throw e; }
  }
  return sendMessage(env, deps, token, job.external_id, job.message_text);
}
/** Executa um job aprovado. Retorna 'sent' | 'retry' | 'failed' | 'deferred' | 'blocked' | 'skipped'. */
export async function dispatchJob(env, deps, jobId) {
  const db = env.DB, now = deps.now();
  const job = await db.prepare('SELECT j.*,d.external_id,d.channel,d.min_interval_minutes,d.daily_limit FROM publication_jobs j JOIN destinations d ON d.id=j.destination_id WHERE j.id=?').bind(jobId).first();
  if (!job || job.status !== 'approved') return 'skipped';
  if ((job.scheduled_for && job.scheduled_for > ts(now)) || (job.next_attempt_at && job.next_attempt_at > ts(now))) return 'deferred';
  if (now.getTime() - parseTs(job.offer_fetched_at).getTime() > MAX_OFFER_AGE_MS) {
    await db.batch([db.prepare("UPDATE publication_jobs SET status='failed',last_error='OFFER_STALE' WHERE id=? AND status='approved'").bind(job.id), evt(db, job.organization_id, 'publication.failed', job.id)]);
    return 'failed';
  }
  if (!(await claim(db, job, now))) return explainNoClaim(db, job, now);
  const attempts = job.attempt_count + 1;
  let definite = true; // true enquanto a requisição de envio ainda não foi emitida
  try {
    const creds = job.channel === 'whatsapp' ? null : await getCredentials(env, job.organization_id, 'telegram');
    definite = false;
    const result = job.channel === 'whatsapp' ? await whatsappSession(env,job.organization_id,'/send','POST',{jid:job.external_id,text:job.message_text,image_url:job.image_url}) : await send(env, deps, creds.bot_token, job);
    await finish(db, job, deps.now(), 'sent', { messageId: String(result.message_id) });
    return 'sent';
  } catch (e) {
    const info = classifyFailure(e, !definite);
    if (info.retryable && info.definite && attempts < MAX_ATTEMPTS) {
      const wait = info.retryAfter ? (info.retryAfter + 1) * 1000 : backoff(attempts, deps.random);
      await finish(db, job, deps.now(), 'retry', { code: info.code, next: addMs(deps.now(), wait) });
      return 'retry';
    }
    await finish(db, job, deps.now(), 'failed', { code: info.code });
    return 'failed';
  }
}


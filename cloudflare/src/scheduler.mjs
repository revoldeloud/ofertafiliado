import { ts, addMs, MINUTE } from './time.mjs';
import { dispatchJob } from './dispatch.mjs';
import { runShopeeSearch, filterOffers, rankOffers } from './offers.mjs';
import { queueJob, isDuplicate } from './publications.mjs';
import { DomainError } from './errors.mjs';

const STUCK_AFTER = 10 * MINUTE, MAX_PENDING_PER_CAMPAIGN = 10;

/** Jobs 'running' por mais de 10 min têm entrega desconhecida: nunca reenviar automaticamente. */
export async function recoverStuckJobs(db, now) {
  const cutoff = ts(addMs(now, -STUCK_AFTER));
  await db.batch([
    db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT lower(hex(randomblob(16))),organization_id,NULL,'publication.delivery_unknown','publication_job',id FROM publication_jobs WHERE status='running' AND claimed_at<?").bind(cutoff),
    db.prepare("UPDATE publication_jobs SET status='failed',last_error='UNKNOWN_DELIVERY' WHERE status='running' AND claimed_at<?").bind(cutoff),
  ]);
}
export async function dispatchDue(env, deps, limit = 20) {
  const nowTs = ts(deps.now());
  const due = await env.DB.prepare(`SELECT j.id FROM publication_jobs j
    JOIN organizations o ON o.id=j.organization_id AND o.publishing_enabled=1
    JOIN campaigns c ON c.id=j.campaign_id AND c.status!='paused'
    JOIN destinations d ON d.id=j.destination_id AND d.enabled=1
    WHERE j.status='approved' AND (j.scheduled_for IS NULL OR j.scheduled_for<=?) AND (j.next_attempt_at IS NULL OR j.next_attempt_at<=?)
    ORDER BY COALESCE(j.scheduled_for,j.created_at),j.id LIMIT ?`).bind(nowTs, nowTs, limit).all();
  const out = [];
  for (const row of due.results) out.push(await dispatchJob(env, deps, row.id));
  return out;
}
/** Uma execução de descoberta para uma campanha ativa: busca real, filtra, deduplica e enfileira até 1 oferta. */
export async function discoverForCampaign(env, deps, campaign) {
  const db = env.DB, now = deps.now();
  const claimed = await db.prepare("UPDATE campaigns SET last_run_at=? WHERE id=? AND organization_id=? AND status='active' AND (last_run_at IS NULL OR datetime(last_run_at,'+'||interval_minutes||' minutes')<=?)").bind(ts(now), campaign.id, campaign.organization_id, ts(now)).run();
  if (!claimed.meta.changes) return 'skipped';
  const audit = (action) => db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) VALUES(?,?,NULL,?,'campaign',?)").bind(crypto.randomUUID(), campaign.organization_id, action, campaign.id);
  const pending = await db.prepare("SELECT count(*) AS n FROM publication_jobs WHERE campaign_id=? AND status='pending_approval'").bind(campaign.id).first();
  if (pending.n >= MAX_PENDING_PER_CAMPAIGN) return 'backlog_full';
  try {
    const keyword = campaign.keywords?.trim() || campaign.niche;
    let found;
    try {
      found = await runShopeeSearch(env, deps, campaign.organization_id, { keyword, relevanceQuery: keyword, sortType: 1, limit: 30 });
    } catch (error) {
      // A busca ordenada da Shopee tem devolvido 10000 em produção.
      // Tentar a MESMA palavra-chave sem ordenação opcional; nunca mudar
      // silenciosamente para catálogo de produtos fora do nicho.
      if (!(error instanceof DomainError) || error.code !== 'SHOPEE_SYSTEM_ERROR') throw error;
      await db.batch([audit('campaign.search_retry_without_sort')]);
      found = await runShopeeSearch(env, deps, campaign.organization_id, { keyword, relevanceQuery: keyword, limit: 30 });
    }
    const fresh = rankOffers(filterOffers(found.items, campaign)).filter((o) => o.affiliate_link_status === 'source_provided');
    for (const offer of fresh) {
      if (await isDuplicate(db, campaign.organization_id, campaign.destination_id, offer.id, now)) continue;
      await queueJob(env, deps, { org: campaign.organization_id, campaignId: campaign.id, destinationId: campaign.destination_id, offerId: offer.id, actorId: null, approved: campaign.auto_approve === 1 });
      return 'queued';
    }
    return 'no_candidates';
  } catch (e) {
    await db.batch([audit(`campaign.discovery_failed:${e instanceof DomainError ? e.code : 'ERROR'}`.slice(0, 80))]);
    return 'failed';
  }
}
export async function runDiscovery(env, deps, limit = 5) {
  const due = await env.DB.prepare(`SELECT c.* FROM campaigns c
    JOIN organizations o ON o.id=c.organization_id AND o.publishing_enabled=1
    JOIN destinations d ON d.id=c.destination_id AND d.enabled=1 AND d.verified_at IS NOT NULL
    JOIN connections k ON k.organization_id=c.organization_id AND k.provider='shopee' AND k.status='verified'
    WHERE c.status='active' AND (c.last_run_at IS NULL OR datetime(c.last_run_at,'+'||c.interval_minutes||' minutes')<=?)
    ORDER BY COALESCE(c.last_run_at,'0'),c.id LIMIT ?`).bind(ts(deps.now()), limit).all();
  const out = [];
  for (const c of due.results) out.push(await discoverForCampaign(env, deps, c));
  return out;
}
export async function runScheduler(env, deps) {
  await recoverStuckJobs(env.DB, deps.now());
  const discovery = await runDiscovery(env, deps);
  const dispatched = await dispatchDue(env, deps);
  return { discovery, dispatched };
}

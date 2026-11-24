import { ts, addMs, MINUTE } from './time.mjs';
import { dispatchJob } from './dispatch.mjs';
import { runShopeeSearch, runMlSearch, runAliExpressSearch, filterOffers, rankOffers } from './offers.mjs';
import { queueJob, isDuplicate } from './publications.mjs';
import { DomainError } from './errors.mjs';
import { isOfferStrictlyRelevant } from './relevance.mjs';
import { runSearchMonitors } from './search-monitors.mjs';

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
/** Bounded rotating cursor: at most two provider pages/run, rotate configured terms after exhaustion.
 * Never bypass approval, deduplication or provider failures by substituting unrelated offers. */
export async function discoverForCampaign(env, deps, campaign) {
  const db=env.DB, now=deps.now();
  const claimed=await db.prepare("UPDATE campaigns SET last_run_at=?,last_run_status='running',last_run_error=NULL WHERE id=? AND organization_id=? AND status='active' AND (last_run_at IS NULL OR datetime(last_run_at,'+'||interval_minutes||' minutes')<=?)").bind(ts(now),campaign.id,campaign.organization_id,ts(now)).run();
  if (!claimed.meta.changes) return 'skipped';
  let page=campaign.search_page || 1;
  let keywordCursor=campaign.keyword_cursor || 0;
  const finish=async (status,error=null)=>{
    await db.batch([
      db.prepare('UPDATE campaigns SET search_page=?,keyword_cursor=?,last_run_status=?,last_run_error=? WHERE id=? AND organization_id=? AND last_run_at=?').bind(page,keywordCursor,status,error,campaign.id,campaign.organization_id,ts(now)),
      db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) VALUES(?,?,NULL,?,'campaign',?)").bind(crypto.randomUUID(),campaign.organization_id,`campaign.discovery_${status}${error ? ':'+error : ''}`,campaign.id),
    ]); return status;
  };
  const pending=await db.prepare("SELECT count(*) AS n FROM publication_jobs WHERE campaign_id=? AND status IN ('pending_approval','approved','running')").bind(campaign.id).first();
  // Auto-aprovadas aguardando envio têm prioridade sobre novas descobertas.
  // Sem isso, uma oferta recém-criada pode ser enviada em todo cron enquanto
  // as antigas ficam adiadas pelo limite do destino até vencerem.
  if (pending.n>=MAX_PENDING_PER_CAMPAIGN || (campaign.auto_approve===1 && pending.n>0)) return finish('backlog_full');
  try {
    const keywords=[...new Set((campaign.keywords||'').split(',').map(x=>x.trim()).filter(Boolean))];
    if (!keywords.length || keywords.join(' ').length > 150) return finish('failed','INVALID_KEYWORDS');
    keywordCursor=((keywordCursor%keywords.length)+keywords.length)%keywords.length;
    let needsLink=false;
    for(let attempt=0;attempt<2;attempt++) {
      const keyword=keywords[keywordCursor];
      const query={keyword,relevanceQuery:keyword,page,limit:30,categoryId:campaign.category_id || null,sortType:1};
      let found;
      try { found=await (campaign.marketplace==='mercado_livre' ? runMlSearch : campaign.marketplace==='aliexpress' ? runAliExpressSearch : runShopeeSearch)(env,deps,campaign.organization_id,query); }
      catch(e) {
        if(campaign.marketplace!=='shopee' || e.code!=='SHOPEE_SYSTEM_ERROR') throw e;
        await db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) VALUES(?,?,NULL,'campaign.search_retry_without_sort','campaign',?)").bind(crypto.randomUUID(),campaign.organization_id,campaign.id).run();
        found=await runShopeeSearch(env,deps,campaign.organization_id,{...query,sortType:null});
      }
      const fresh=rankOffers(filterOffers(found.items.filter(o=>isOfferStrictlyRelevant(o.title,keyword)),campaign),campaign.ranking_mode || 'best_deal');
      for(const offer of fresh) {
        if(!['source_provided','user_authorized'].includes(offer.affiliate_link_status)){needsLink=true;continue;}
        if(await isDuplicate(db,campaign.organization_id,campaign.destination_id,offer.id,now))continue;
        try { await queueJob(env,deps,{org:campaign.organization_id,campaignId:campaign.id,destinationId:campaign.destination_id,offerId:offer.id,actorId:null,approved:campaign.auto_approve===1}); }
        catch(e){if(e.code==='DUPLICATE')continue;throw e;}
        // One accepted offer consumes this keyword's turn. Start the next
        // scheduled cycle at the next keyword so a popular term cannot monopolize
        // every publication while its provider has more pages available.
        keywordCursor=(keywordCursor+1)%keywords.length;
        page=1;
        return finish('queued');
      }
      if(found.hasNextPage && page<33) page++;
      else { page=1; keywordCursor=(keywordCursor+1)%keywords.length; }
    }
    return finish(needsLink ? 'awaiting_affiliate_link' : 'no_candidates');
  } catch(e){
    // A persistent provider error on a deep page must not pin the campaign there forever.
    // Retry the same keyword from page one on the next scheduled run and keep the failure visible.
    if (campaign.marketplace==='shopee' && e.code==='SHOPEE_SYSTEM_ERROR' && page>1) {
      page=1;
      await db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) VALUES(?,?,NULL,'campaign.search_cursor_reset_after_provider_error','campaign',?)").bind(crypto.randomUUID(),campaign.organization_id,campaign.id).run();
    }
    return finish('failed',e instanceof DomainError ? e.code : 'INTERNAL_ERROR');
  }
}
export async function runDiscovery(env, deps, limit = 5) {
  const due = await env.DB.prepare(`SELECT c.* FROM campaigns c
    JOIN organizations o ON o.id=c.organization_id AND o.publishing_enabled=1
    JOIN destinations d ON d.id=c.destination_id AND d.enabled=1 AND d.verified_at IS NOT NULL
    JOIN connections k ON k.organization_id=c.organization_id AND k.provider=c.marketplace AND k.status='verified'
    WHERE c.status='active' AND (c.last_run_at IS NULL OR datetime(c.last_run_at,'+'||c.interval_minutes||' minutes')<=?)
    ORDER BY COALESCE(c.last_run_at,'0'),c.id LIMIT ?`).bind(ts(deps.now()), limit).all();
  const out = [];
  for (const c of due.results) out.push(await discoverForCampaign(env, deps, c));
  return out;
}
export async function runScheduler(env, deps) {
  await recoverStuckJobs(env.DB, deps.now());
  const discovery = await runDiscovery(env, deps);
  const monitoring = await runSearchMonitors(env, deps);
  const dispatched = await dispatchDue(env, deps);
  return { discovery, monitoring, dispatched };
}


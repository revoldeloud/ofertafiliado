import {DomainError} from './campaigns.mjs';
const fail=(code,status)=>{throw new DomainError(code,status)};
const safe=/^[A-Za-z0-9_-]{1,128}$/;
const fields='id,campaign_id,destination_id,offer_id,status,idempotency_key,scheduled_for,message_snapshot,approved_by,approved_at,completed_at,created_at';
const writeAccess="EXISTS (SELECT 1 FROM memberships WHERE user_id=? AND organization_id=? AND role IN ('owner','operator'))";
async function member(db,identity,org,write=false){
 if(!identity?.userId)fail('UNAUTHORIZED',401);if(!safe.test(org||''))fail('NOT_FOUND',404);
 const result=await db.prepare('SELECT role FROM memberships WHERE user_id=? AND organization_id=?').bind(identity.userId,org).first();
 if(!result)fail('NOT_FOUND',404);if(write&&!['owner','operator'].includes(result.role))fail('FORBIDDEN',403);
}
function renderMessage(offer){
 const lines=[offer.title];
 if(offer.price_amount!==null&&offer.price_amount!==undefined&&offer.currency)lines.push(`Preço: ${offer.currency} ${Number(offer.price_amount).toFixed(2)}`);
 lines.push(offer.affiliate_url);
 const text=lines.join('\n');if(text.length>4096)fail('MESSAGE_TOO_LONG',422);return text;
}
export async function listPublicationJobs(db,identity,org){
 await member(db,identity,org);
 return (await db.prepare(`SELECT ${fields} FROM publication_jobs WHERE organization_id=? AND EXISTS (SELECT 1 FROM memberships WHERE user_id=? AND organization_id=?) ORDER BY created_at DESC,id LIMIT 100`).bind(org,identity.userId,org).all()).results;
}
export async function createPublicationJob(db,identity,org,{campaignId,destinationId,offerId}={}){
 await member(db,identity,org,true);
 if(![campaignId,destinationId,offerId].every(v=>typeof v==='string'&&safe.test(v)))fail('INVALID_PUBLICATION',400);
 const [campaign,destination,offer]=await Promise.all([
  db.prepare('SELECT id,status FROM campaigns WHERE id=? AND organization_id=?').bind(campaignId,org).first(),
  db.prepare("SELECT d.id,d.enabled,d.verified_at FROM destinations d JOIN connections c ON c.id=d.connection_id AND c.organization_id=d.organization_id WHERE d.id=? AND d.organization_id=? AND d.channel='telegram' AND c.provider='telegram' AND c.status='verified'").bind(destinationId,org).first(),
  db.prepare("SELECT id,title,price_amount,currency,affiliate_url,affiliate_link_status FROM offers WHERE id=? AND organization_id=?").bind(offerId,org).first()
 ]);
 if(!campaign||!destination||!offer)fail('NOT_FOUND',404);
 if(campaign.status==='paused')fail('CAMPAIGN_PAUSED',409);
 if(destination.enabled!==1||!destination.verified_at)fail('DESTINATION_NOT_VERIFIED',409);
 if(offer.affiliate_link_status!=='verified'||!offer.affiliate_url)fail('AFFILIATE_LINK_UNVERIFIED',409);
 const snapshot=renderMessage(offer),idempotencyKey=`${campaignId}:${destinationId}:${offerId}`;
 const existing=await db.prepare(`SELECT ${fields} FROM publication_jobs WHERE organization_id=? AND idempotency_key=?`).bind(org,idempotencyKey).first();
 if(existing)return {...existing,reused:true};
 const id=crypto.randomUUID();
 const result=await db.batch([
  db.prepare(`INSERT OR IGNORE INTO publication_jobs(id,organization_id,campaign_id,destination_id,offer_id,status,idempotency_key,message_snapshot) SELECT ?,?,?,?,?,'pending_approval',?,? WHERE ${writeAccess} AND EXISTS(SELECT 1 FROM campaigns WHERE id=? AND organization_id=? AND status!='paused') AND EXISTS(SELECT 1 FROM destinations d JOIN connections c ON c.id=d.connection_id AND c.organization_id=d.organization_id WHERE d.id=? AND d.organization_id=? AND d.channel='telegram' AND d.enabled=1 AND d.verified_at IS NOT NULL AND c.provider='telegram' AND c.status='verified') AND EXISTS(SELECT 1 FROM offers WHERE id=? AND organization_id=? AND affiliate_link_status='verified' AND affiliate_url=?)`).bind(id,org,campaignId,destinationId,offerId,idempotencyKey,snapshot,identity.userId,org,campaignId,org,destinationId,org,offerId,org,offer.affiliate_url),
  db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'publication.pending_approval','publication_job',? WHERE changes()>0").bind(crypto.randomUUID(),org,identity.userId,id)
 ]);
 if(!result[0].meta.changes){const duplicate=await db.prepare(`SELECT ${fields} FROM publication_jobs WHERE organization_id=? AND idempotency_key=?`).bind(org,idempotencyKey).first();if(duplicate)return {...duplicate,reused:true};fail('PUBLICATION_NOT_ALLOWED',409)}
 return db.prepare(`SELECT ${fields} FROM publication_jobs WHERE id=? AND organization_id=?`).bind(id,org).first();
}
export async function approvePublicationJob(db,identity,org,id){
 await member(db,identity,org,true);if(!safe.test(id||''))fail('NOT_FOUND',404);
 const result=await db.batch([
  db.prepare(`UPDATE publication_jobs SET status='approved',approved_by=?,approved_at=CURRENT_TIMESTAMP WHERE id=? AND organization_id=? AND status='pending_approval' AND ${writeAccess} AND EXISTS(SELECT 1 FROM destinations d JOIN connections c ON c.id=d.connection_id AND c.organization_id=d.organization_id WHERE d.id=publication_jobs.destination_id AND d.enabled=1 AND d.verified_at IS NOT NULL AND c.provider='telegram' AND c.status='verified') AND EXISTS(SELECT 1 FROM offers o WHERE o.id=publication_jobs.offer_id AND o.organization_id=publication_jobs.organization_id AND o.affiliate_link_status='verified' AND o.affiliate_url IS NOT NULL)`).bind(identity.userId,id,org,identity.userId,org),
  db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'publication.approved','publication_job',id FROM publication_jobs WHERE id=? AND organization_id=? AND changes()>0").bind(crypto.randomUUID(),org,identity.userId,id,org)
 ]);
 if(!result[0].meta.changes)fail('INVALID_PUBLICATION_STATE',409);
 return db.prepare(`SELECT ${fields} FROM publication_jobs WHERE id=? AND organization_id=?`).bind(id,org).first();
}
export async function cancelPublicationJob(db,identity,org,id){
 await member(db,identity,org,true);if(!safe.test(id||''))fail('NOT_FOUND',404);
 const result=await db.batch([
  db.prepare(`UPDATE publication_jobs SET status='cancelled' WHERE id=? AND organization_id=? AND status IN ('pending_approval','approved') AND ${writeAccess}`).bind(id,org,identity.userId,org),
  db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'publication.cancelled','publication_job',id FROM publication_jobs WHERE id=? AND organization_id=? AND changes()>0").bind(crypto.randomUUID(),org,identity.userId,id,org)
 ]);
 if(!result[0].meta.changes)fail('INVALID_PUBLICATION_STATE',409);
 return {id,status:'cancelled'};
}

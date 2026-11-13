/** Campaign domain: caller MUST authenticate the user independently. Never accept
 * the user identity from an untrusted request body or header. */
export class DomainError extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status; }
}
const fail = (code, status) => { throw new DomainError(code, status); };
const text = (value, max) => typeof value === 'string' && value.trim().length >= 2 && value.trim().length <= max ? value.trim() : null;
function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('INVALID_CAMPAIGN', 400);
  const name = text(input.name, 100), niche = text(input.niche, 100);
  const keywords = typeof input.keywords === 'string' && input.keywords.length <= 500 ? input.keywords.trim() : null;
  if (!name || !niche || keywords === null || !['shopee', 'mercado_livre'].includes(input.marketplace)) fail('INVALID_CAMPAIGN', 400);
  return { name, niche, keywords, marketplace: input.marketplace };
}
async function role(db, identity, organizationId, write = false) {
  if (!identity || typeof identity.userId !== 'string' || !identity.userId) fail('UNAUTHORIZED', 401);
  if (typeof organizationId !== 'string' || !organizationId) fail('NOT_FOUND', 404);
  const member = await db.prepare('SELECT role FROM memberships WHERE user_id=? AND organization_id=?').bind(identity.userId, organizationId).first();
  if (!member) fail('NOT_FOUND', 404);
  if (write && !['owner', 'operator'].includes(member.role)) fail('FORBIDDEN', 403);
}
const fields = 'id,name,marketplace,niche,keywords,status,interval_minutes,created_at';
const canWrite = "EXISTS (SELECT 1 FROM memberships WHERE user_id=? AND organization_id=? AND role IN ('owner','operator'))";
export async function listCampaigns(db, identity, org) {
  await role(db, identity, org);
  const result = await db.prepare(`SELECT ${fields} FROM campaigns WHERE organization_id=? AND EXISTS (SELECT 1 FROM memberships WHERE user_id=? AND organization_id=?) ORDER BY created_at DESC,id LIMIT 100`).bind(org,identity.userId,org).all();
  return result.results;
}
export async function createCampaign(db, identity, org, input) {
  await role(db, identity, org, true);
  const data = validate(input), id = crypto.randomUUID(), audit = crypto.randomUUID();
  const result = await db.batch([
    db.prepare(`INSERT INTO campaigns(id,organization_id,name,marketplace,niche,keywords) SELECT ?,?,?,?,?,? WHERE ${canWrite}`).bind(id,org,data.name,data.marketplace,data.niche,data.keywords,identity.userId,org),
    db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'campaign.created','campaign',? WHERE changes()>0").bind(audit,org,identity.userId,id)
  ]);
  if (!result[0].meta.changes) fail('FORBIDDEN',403);
  return db.prepare(`SELECT ${fields} FROM campaigns WHERE organization_id=? AND id=?`).bind(org,id).first();
}
export async function updateCampaign(db, identity, org, id, input) {
  await role(db, identity, org, true);
  const data = validate(input);
  const results = await db.batch([
    db.prepare(`UPDATE campaigns SET name=?,marketplace=?,niche=?,keywords=? WHERE organization_id=? AND id=? AND ${canWrite}`).bind(data.name,data.marketplace,data.niche,data.keywords,org,id,identity.userId,org),
    db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?, 'campaign.updated','campaign',id FROM campaigns WHERE organization_id=? AND id=? AND changes()>0").bind(crypto.randomUUID(),org,identity.userId,org,id)
  ]);
  if (!results[0].meta.changes) fail('NOT_FOUND',404);
  return db.prepare(`SELECT ${fields} FROM campaigns WHERE organization_id=? AND id=?`).bind(org,id).first();
}
export async function pauseCampaign(db, identity, org, id) {
  await role(db, identity, org, true);
  const results = await db.batch([
    db.prepare(`UPDATE campaigns SET status='paused' WHERE organization_id=? AND id=? AND status != 'paused' AND ${canWrite}`).bind(org,id,identity.userId,org),
    db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?, 'campaign.paused','campaign',id FROM campaigns WHERE organization_id=? AND id=? AND changes()>0").bind(crypto.randomUUID(),org,identity.userId,org,id)
  ]);
  await role(db, identity, org, true);
  const campaign = await db.prepare(`SELECT ${fields} FROM campaigns WHERE organization_id=? AND id=?`).bind(org,id).first();
  if (!campaign) fail('NOT_FOUND',404);
  return campaign;
}
/** Return a paused campaign to draft; execution is not implemented. */
export async function resumeCampaign(db, identity, org, id) {
  await role(db, identity, org, true);
  await db.batch([
    db.prepare(`UPDATE campaigns SET status='draft' WHERE organization_id=? AND id=? AND status='paused' AND ${canWrite}`).bind(org,id,identity.userId,org),
    db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?, 'campaign.resumed_to_draft','campaign',id FROM campaigns WHERE organization_id=? AND id=? AND changes()>0").bind(crypto.randomUUID(),org,identity.userId,org,id)
  ]);
  await role(db, identity, org, true);
  const campaign = await db.prepare(`SELECT ${fields} FROM campaigns WHERE organization_id=? AND id=?`).bind(org,id).first();
  if (!campaign) fail('NOT_FOUND',404);
  return campaign;
}

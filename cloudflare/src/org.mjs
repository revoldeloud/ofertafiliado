import { fail, isUniqueViolation } from './errors.mjs';
import { requireRole, OWNER, WRITER } from './guards.mjs';
import { auditIfChanged } from './audit.mjs';
import { ts } from './time.mjs';
import { inviteExpiry } from './identity.mjs';

export async function me(db, identity) {
  const r = await db.prepare('SELECT m.organization_id,o.name AS organization_name,m.role,o.publishing_enabled FROM memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=? ORDER BY o.created_at,o.id').bind(identity.userId).all();
  return { user: { id: identity.userId, email: identity.email }, memberships: r.results };
}
export async function overview(db, identity, org, now) {
  const role = await requireRole(db, identity, org);
  const since = ts(new Date(now.getTime() - 7 * 86_400_000));
  const [o, camp, offers, dest, jobs, sent, conns] = await db.batch([
    db.prepare('SELECT id,name,publishing_enabled FROM organizations WHERE id=?').bind(org),
    db.prepare('SELECT status,count(*) AS n FROM campaigns WHERE organization_id=? GROUP BY status').bind(org),
    db.prepare('SELECT count(*) AS n FROM offers WHERE organization_id=?').bind(org),
    db.prepare('SELECT count(*) AS total,coalesce(sum(enabled),0) AS enabled FROM destinations WHERE organization_id=?').bind(org),
    db.prepare('SELECT status,count(*) AS n FROM publication_jobs WHERE organization_id=? GROUP BY status').bind(org),
    db.prepare("SELECT count(*) AS n FROM publication_jobs WHERE organization_id=? AND status='sent' AND sent_at>?").bind(org, since),
    db.prepare('SELECT provider,status FROM connections WHERE organization_id=?').bind(org),
  ]);
  const tally = (rows, keys) => Object.fromEntries(keys.map((k) => [k, rows.results.find((r) => r.status === k)?.n ?? 0]));
  return {
    organization: o.results[0], role,
    campaigns: tally(camp, ['draft', 'active', 'paused']),
    offers: offers.results[0].n,
    destinations: dest.results[0],
    jobs: tally(jobs, ['pending_approval', 'approved', 'running', 'sent', 'failed', 'cancelled']),
    sent_last_7d: sent.results[0].n,
    connections: conns.results,
  };
}
/** Kill switch por organização. Pausar: operador ou dono. Retomar: somente dono. */
export async function setPublishing(db, identity, org, enabled) {
  await requireRole(db, identity, org, enabled ? 'owner' : 'write');
  const guard = enabled ? OWNER : WRITER;
  const r = await db.batch([
    db.prepare(`UPDATE organizations SET publishing_enabled=? WHERE id=? AND publishing_enabled!=? AND ${guard}`).bind(enabled ? 1 : 0, org, enabled ? 1 : 0, identity.userId, org),
    auditIfChanged(db, org, identity.userId, enabled ? 'publishing.resumed' : 'publishing.paused', 'organization', org),
  ]);
  void r;
  return { publishing_enabled: enabled };
}
export async function listAudit(db, identity, org) {
  await requireRole(db, identity, org);
  return (await db.prepare('SELECT id,actor_id,action,resource_type,resource_id,created_at FROM audit_events WHERE organization_id=? ORDER BY created_at DESC,id LIMIT 100').bind(org).all()).results;
}
export async function listMembers(db, identity, org) {
  await requireRole(db, identity, org, 'owner');
  const members = (await db.prepare('SELECT u.id AS user_id,u.email,m.role FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.organization_id=? ORDER BY u.email').bind(org).all()).results;
  const invitations = (await db.prepare('SELECT id,email,role,expires_at,created_at FROM invitations WHERE organization_id=? AND accepted_at IS NULL ORDER BY created_at DESC').bind(org).all()).results;
  return { members, invitations };
}
export async function createInvitation(db, identity, org, input, now) {
  await requireRole(db, identity, org, 'owner');
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !['operator', 'viewer'].includes(input?.role)) fail('INVALID_INVITATION', 400);
  const id = crypto.randomUUID();
  try {
    const r = await db.batch([
      db.prepare(`INSERT INTO invitations(id,organization_id,email,role,invited_by,expires_at) SELECT ?,?,?,?,?,? WHERE ${OWNER}`).bind(id, org, email, input.role, identity.userId, inviteExpiry(now), identity.userId, org),
      auditIfChanged(db, org, identity.userId, 'invitation.created', 'invitation', id),
    ]);
    if (!r[0].meta.changes) fail('FORBIDDEN', 403);
  } catch (e) { if (isUniqueViolation(e)) fail('INVITATION_EXISTS', 409); throw e; }
  return { id, email, role: input.role };
}
export async function revokeInvitation(db, identity, org, id) {
  await requireRole(db, identity, org, 'owner');
  const r = await db.batch([
    db.prepare(`DELETE FROM invitations WHERE organization_id=? AND id=? AND accepted_at IS NULL AND ${OWNER}`).bind(org, id, identity.userId, org),
    auditIfChanged(db, org, identity.userId, 'invitation.revoked', 'invitation', id),
  ]);
  if (!r[0].meta.changes) fail('NOT_FOUND', 404);
  return { revoked: true };
}

/** Revoga membros aceitos; proprietários exigem transferência de titularidade separada. */
export async function revokeMember(db, identity, org, userId) {
  await requireRole(db, identity, org, 'owner');
  if (typeof userId !== 'string' || !userId || userId.length > 64) fail('NOT_FOUND', 404);
  const member = await db.prepare('SELECT role FROM memberships WHERE organization_id=? AND user_id=?').bind(org, userId).first();
  if (!member) fail('NOT_FOUND', 404);
  if (member.role === 'owner' || userId === identity.userId) fail('OWNER_PROTECTED', 409);
  const r = await db.batch([
    db.prepare(`DELETE FROM memberships WHERE organization_id=? AND user_id=? AND role IN ('operator','viewer') AND ${OWNER}`).bind(org, userId, identity.userId, org),
    auditIfChanged(db, org, identity.userId, 'membership.revoked', 'user', userId),
    db.prepare('DELETE FROM invitations WHERE organization_id=? AND email=(SELECT email FROM users WHERE id=?) AND accepted_at IS NULL AND changes()>0').bind(org, userId),
  ]);
  if (!r[0].meta.changes) fail('CONFLICT', 409);
  return { revoked: true };
}

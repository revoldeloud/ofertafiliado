import { fail } from './errors.mjs';
/** Fragmentos SQL que revalidam o papel no próprio comando de gravação (evita corrida com revogação). */
export const WRITER = "EXISTS (SELECT 1 FROM memberships WHERE user_id=? AND organization_id=? AND role IN ('owner','operator'))";
export const OWNER = "EXISTS (SELECT 1 FROM memberships WHERE user_id=? AND organization_id=? AND role='owner')";
const LEVELS = { read: null, write: ['owner', 'operator'], owner: ['owner'] };

/** Retorna o papel do usuário na organização ou lança 401/404/403. 404 para não-membros (sem vazar existência). */
export async function requireRole(db, identity, orgId, level = 'read') {
  if (!identity || typeof identity.userId !== 'string' || !identity.userId) fail('UNAUTHORIZED', 401);
  if (typeof orgId !== 'string' || !orgId || orgId.length > 64) fail('NOT_FOUND', 404);
  const member = await db.prepare('SELECT role FROM memberships WHERE user_id=? AND organization_id=?').bind(identity.userId, orgId).first();
  if (!member) fail('NOT_FOUND', 404);
  const allowed = LEVELS[level];
  if (allowed && !allowed.includes(member.role)) fail('FORBIDDEN', 403);
  return member.role;
}

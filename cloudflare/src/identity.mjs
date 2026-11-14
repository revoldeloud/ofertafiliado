import { fail, isUniqueViolation } from './errors.mjs';
import { ts, addMs, DAY } from './time.mjs';
const ownerList = (env) => String(env.OWNER_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

async function acceptInvitations(db, userId, email, now) {
  const pending = await db.prepare('SELECT 1 AS n FROM invitations WHERE email=? AND accepted_at IS NULL AND expires_at>? LIMIT 1').bind(email, ts(now)).first();
  if (!pending) return;
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO memberships(user_id,organization_id,role) SELECT ?,organization_id,role FROM invitations WHERE email=? AND accepted_at IS NULL AND expires_at>?").bind(userId, email, ts(now)),
    db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT lower(hex(randomblob(16))),organization_id,?,'invitation.accepted','invitation',id FROM invitations WHERE email=? AND accepted_at IS NULL AND expires_at>?").bind(userId, email, ts(now)),
    db.prepare('UPDATE invitations SET accepted_at=? WHERE email=? AND accepted_at IS NULL AND expires_at>?').bind(ts(now), email, ts(now)),
  ]);
}
/** E-mail verificado → usuário. Provisiona apenas donos listados em OWNER_EMAILS ou convidados; senão 403. */
export async function resolveIdentity(env, email, now) {
  const db = env.DB;
  let user = await db.prepare('SELECT id FROM users WHERE email=?').bind(email).first();
  if (!user) {
    const id = crypto.randomUUID();
    if (ownerList(env).includes(email)) {
      const org = crypto.randomUUID();
      try {
        await db.batch([
          db.prepare('INSERT INTO organizations(id,name) VALUES(?,?)').bind(org, `Organização de ${email.split('@')[0]}`.slice(0, 100)),
          db.prepare("INSERT INTO users(id,email,password_hash) VALUES(?,?,'!federated')").bind(id, email),
          db.prepare("INSERT INTO memberships(user_id,organization_id,role) VALUES(?,?,'owner')").bind(id, org),
          db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) VALUES(?,?,?,'user.provisioned_owner','user',?)").bind(crypto.randomUUID(), org, id, id),
        ]);
      } catch (e) { if (!isUniqueViolation(e)) throw e; }
    } else {
      const invite = await db.prepare('SELECT 1 AS n FROM invitations WHERE email=? AND accepted_at IS NULL AND expires_at>? LIMIT 1').bind(email, ts(now)).first();
      if (!invite) fail('NOT_PROVISIONED', 403);
      try { await db.prepare("INSERT INTO users(id,email,password_hash) VALUES(?,?,'!federated')").bind(id, email).run(); }
      catch (e) { if (!isUniqueViolation(e)) throw e; }
    }
    user = await db.prepare('SELECT id FROM users WHERE email=?').bind(email).first();
    if (!user) fail('NOT_PROVISIONED', 403);
  }
  await acceptInvitations(db, user.id, email, now);
  return { userId: user.id, email };
}
export const inviteExpiry = (now) => ts(addMs(now, 7 * DAY));

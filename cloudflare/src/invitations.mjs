import {DomainError} from './campaigns.mjs';

const fail=(code,status)=>{throw new DomainError(code,status)};
const emailPattern=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hex=/^[a-f0-9]{64}$/;
const encoder=new TextEncoder();
const toHex=bytes=>Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
const digest=async value=>toHex(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
const ownerCheck="EXISTS (SELECT 1 FROM memberships WHERE user_id=? AND organization_id=? AND role='owner')";

export async function createInvitation(db,identity,organizationId,{email,role}={}){
 if(!identity||typeof identity.userId!=='string'||!identity.userId)fail('UNAUTHORIZED',401);
 if(typeof organizationId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(organizationId))fail('NOT_FOUND',404);
 const normalized=typeof email==='string'?email.trim().toLowerCase():'';
 if(normalized.length>254||!emailPattern.test(normalized)||!['operator','viewer'].includes(role))fail('INVALID_INVITATION',400);
 const membership=await db.prepare('SELECT role FROM memberships WHERE user_id=? AND organization_id=?').bind(identity.userId,organizationId).first();
 if(!membership)fail('NOT_FOUND',404);if(membership.role!=='owner')fail('FORBIDDEN',403);
 const token=toHex(crypto.getRandomValues(new Uint8Array(32))),tokenHash=await digest(token),id=crypto.randomUUID(),emailHash=await digest(normalized);
 const results=await db.batch([
  db.prepare(`INSERT INTO identity_invitations(id,token_hash,organization_id,email_hash,role,invited_by,expires_at) SELECT ?,?,?,?,?,?,datetime('now','+7 days') WHERE ${ownerCheck}`).bind(id,tokenHash,organizationId,emailHash,role,identity.userId,identity.userId,organizationId),
  db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'invitation.created','identity_invitation',? WHERE changes()>0").bind(crypto.randomUUID(),organizationId,identity.userId,id)
 ]);
 if(!results[0].meta.changes)fail('FORBIDDEN',403);
 return {id,token,role,expires_in:604800};
}

/** Redeems an invitation only after the Google identity is verified and its email is verified.
 * Existing accounts are never linked by email: an existing user without the same issuer+sub mapping must use an explicit account-linking flow. */
export async function acceptInvitation(db,identity,token){
 if(typeof token!=='string'||!hex.test(token))fail('INVALID_INVITATION',400);
 if(!identity||identity.issuer!=='https://accounts.google.com'||typeof identity.subject!=='string'||!identity.subject||identity.emailVerified!==true||typeof identity.email!=='string')fail('INVITATION_IDENTITY_UNVERIFIED',403);
 const email=identity.email.trim().toLowerCase();if(email.length>254||!emailPattern.test(email))fail('INVITATION_IDENTITY_UNVERIFIED',403);
 const tokenHash=await digest(token),emailHash=await digest(email);
 const invitation=await db.prepare(`SELECT i.id,i.organization_id,i.role,i.email_hash FROM identity_invitations i JOIN memberships m ON m.user_id=i.invited_by AND m.organization_id=i.organization_id AND m.role='owner' WHERE i.token_hash=? AND i.email_hash=? AND i.expires_at>datetime('now')`).bind(tokenHash,emailHash).first();
 if(!invitation)fail('INVALID_INVITATION',403);
 const linked=await db.prepare('SELECT user_id FROM federated_identities WHERE issuer=? AND subject=?').bind(identity.issuer,identity.subject).first();
 const existingUser=await db.prepare('SELECT id FROM users WHERE lower(email)=?').bind(email).first();
 if(linked){
  const userId=linked.user_id;
  const results=await db.batch([
   db.prepare(`INSERT INTO memberships(user_id,organization_id,role) SELECT ?,i.organization_id,i.role FROM identity_invitations i JOIN memberships owner ON owner.user_id=i.invited_by AND owner.organization_id=i.organization_id AND owner.role='owner' WHERE i.token_hash=? AND i.email_hash=? AND i.expires_at>datetime('now') ON CONFLICT(user_id,organization_id) DO NOTHING`).bind(userId,tokenHash,emailHash),
   db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?, 'invitation.accepted','identity_invitation',i.id FROM identity_invitations i JOIN memberships m ON m.user_id=i.invited_by AND m.organization_id=i.organization_id AND m.role='owner' WHERE i.token_hash=? AND i.email_hash=? AND i.expires_at>datetime('now') AND EXISTS (SELECT 1 FROM federated_identities f WHERE f.issuer=? AND f.subject=? AND f.user_id=?)").bind(crypto.randomUUID(),invitation.organization_id,userId,tokenHash,emailHash,identity.issuer,identity.subject,userId),
   db.prepare('DELETE FROM identity_invitations WHERE token_hash=? AND email_hash=? AND expires_at>datetime(\'now\')').bind(tokenHash,emailHash)
  ]);
  if(!results[2].meta.changes)fail('INVALID_INVITATION',403);
  return userId;
 }
 if(existingUser)fail('ACCOUNT_LINK_REQUIRED',409);
 const userId=crypto.randomUUID(),unusablePasswordMarker=`federated-only:${toHex(crypto.getRandomValues(new Uint8Array(24)))}`;
 const results=await db.batch([
  db.prepare(`INSERT INTO users(id,email,password_hash) SELECT ?,?,? FROM identity_invitations i JOIN memberships owner ON owner.user_id=i.invited_by AND owner.organization_id=i.organization_id AND owner.role='owner' WHERE i.token_hash=? AND i.email_hash=? AND i.expires_at>datetime('now') AND NOT EXISTS (SELECT 1 FROM users WHERE lower(email)=?)`).bind(userId,email,unusablePasswordMarker,tokenHash,emailHash,email),
  db.prepare("INSERT INTO federated_identities(issuer,subject,user_id) SELECT ?,?,? WHERE changes()>0").bind(identity.issuer,identity.subject,userId),
  db.prepare('INSERT INTO memberships(user_id,organization_id,role) SELECT ?,organization_id,role FROM identity_invitations WHERE token_hash=? AND email_hash=? AND expires_at>datetime(\'now\') AND changes()>0').bind(userId,tokenHash,emailHash),
  db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?, 'invitation.accepted','identity_invitation',i.id FROM identity_invitations i WHERE i.token_hash=? AND i.email_hash=? AND EXISTS (SELECT 1 FROM memberships WHERE user_id=? AND organization_id=i.organization_id)").bind(crypto.randomUUID(),invitation.organization_id,userId,tokenHash,emailHash,userId),
  db.prepare("DELETE FROM identity_invitations WHERE token_hash=? AND email_hash=? AND EXISTS (SELECT 1 FROM memberships WHERE user_id=? AND organization_id=identity_invitations.organization_id)").bind(tokenHash,emailHash,userId)
 ]);
 if(!results[0].meta.changes){if(await db.prepare('SELECT 1 AS found FROM users WHERE lower(email)=?').bind(email).first())fail('ACCOUNT_LINK_REQUIRED',409);fail('INVALID_INVITATION',403)}
 return userId;
}

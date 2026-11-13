import {createRemoteJWKSet, jwtVerify} from 'jose';
import {acceptInvitation} from './invitations.mjs';

const googleIssuer='https://accounts.google.com';
const googleKeys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const encoder=new TextEncoder();
const cookieName='__Host-of_session';
const tokenPattern=/^[a-f0-9]{64}$/;
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
const digest=async token=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(token)));

/** Verify Google signatures and claims. Mapping by issuer+subject is explicit;
 * no account is created or linked by email. */
export function createGoogleVerifier(clientId, keyset=googleKeys) {
  if (typeof clientId!=='string' || !clientId.trim()) throw new Error('Missing OAuth client ID');
  return async token=>{
    if(typeof token!=='string' || token.length>16384) return null;
    try {
      const {payload}=await jwtVerify(token,keyset,{audience:clientId,issuer:[googleIssuer,'accounts.google.com'],algorithms:['RS256'],requiredClaims:['sub','exp','iat']});
      if(typeof payload.sub!=='string'||!payload.sub||payload.sub.length>255) return null;
      return {issuer:googleIssuer,subject:payload.sub,email:typeof payload.email==='string'?payload.email:undefined,emailVerified:payload.email_verified===true};
    } catch { return null; }
  };
}
function parseSession(request) {
  const parts=(request.headers.get('cookie')||'').split(';').map(x=>x.trim());
  const matches=parts.filter(x=>x.startsWith(cookieName+'='));
  if(matches.length!==1) return null;
  const token=matches[0].slice(cookieName.length+1);
  return tokenPattern.test(token)?token:null;
}
export async function authenticateSession(request,env) {
  const token=parseSession(request); if(!token || !env?.DB) return null;
  const user=await env.DB.prepare("SELECT user_id FROM secure_sessions WHERE token_hash=? AND expires_at>datetime('now')").bind(await digest(token)).first();
  return user ? {userId:user.user_id}:null;
}
export async function issueSession(db,identity,invitationToken) {
  if(!identity || identity.issuer!==googleIssuer || typeof identity.subject!=='string') return null;
  const linked=await db.prepare('SELECT user_id FROM federated_identities WHERE issuer=? AND subject=?').bind(identity.issuer,identity.subject).first();
  const userId=invitationToken?await acceptInvitation(db,identity,invitationToken):linked?.user_id;
  if(!userId) return null;
  // Expired rows grant no access, but must also be removed from persistent storage.
  await db.prepare("DELETE FROM secure_sessions WHERE expires_at<=datetime('now')").run();
  const token=hex(crypto.getRandomValues(new Uint8Array(32)));
  await db.prepare("INSERT INTO secure_sessions(token_hash,user_id,expires_at) VALUES(?,?,datetime('now','+12 hours'))").bind(await digest(token),userId).run();
  return `${cookieName}=${token}; Path=/; Max-Age=43200; Secure; HttpOnly; SameSite=Strict`;
}
export async function revokeSession(request,db) {
  const token=parseSession(request);
  if(token) await db.prepare('DELETE FROM secure_sessions WHERE token_hash=?').bind(await digest(token)).run();
  return `${cookieName}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict`;
}

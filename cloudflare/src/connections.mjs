import {DomainError} from './campaigns.mjs';
import {encryptCredential, rotateCredential} from './credential-vault.mjs';
const fail=(code,status)=>{throw new DomainError(code,status)};
const safe=/^[A-Za-z0-9_-]{1,128}$/;
const providers=new Set(['shopee','mercado_livre','telegram']);
async function requireMember(db,identity,org,owner=false){
 if(!identity||typeof identity.userId!=='string'||!identity.userId)fail('UNAUTHORIZED',401);
 if(typeof org!=='string'||!safe.test(org))fail('NOT_FOUND',404);
 const m=await db.prepare('SELECT role FROM memberships WHERE user_id=? AND organization_id=?').bind(identity.userId,org).first();
 if(!m)fail('NOT_FOUND',404);if(owner&&m.role!=='owner')fail('FORBIDDEN',403);
}
const columns='id,provider,status,created_at';
const ownerCheck="EXISTS (SELECT 1 FROM memberships WHERE user_id=? AND organization_id=? AND role='owner')";
/** Credentials are server-only and not returned by any of these functions. */
export async function listConnections(db,identity,org){
 await requireMember(db,identity,org);
 const result=await db.prepare(`SELECT ${columns} FROM connections WHERE organization_id=? AND EXISTS (SELECT 1 FROM memberships WHERE user_id=? AND organization_id=?) ORDER BY created_at DESC,id`).bind(org,identity.userId,org).all();
 return result.results;
}
export async function createConnection(db,identity,org,{provider,credential}={},keyConfig){
 await requireMember(db,identity,org,true);
 if(!providers.has(provider)||typeof credential!=='string'||!credential.length)fail('INVALID_CONNECTION',400);
 const id=crypto.randomUUID();const context={organizationId:org,connectionId:id,provider};const encrypted=await encryptCredential(credential,context,keyConfig||{});
 const result=await db.batch([
  db.prepare(`INSERT INTO connections(id,organization_id,provider,status,encrypted_credentials) SELECT ?,?,?,'not_verified',? WHERE ${ownerCheck}`).bind(id,org,provider,JSON.stringify(encrypted),identity.userId,org),
  db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'connection.created','connection',? WHERE changes()>0").bind(crypto.randomUUID(),org,identity.userId,id)
 ]);
 if(!result[0].meta.changes)fail('FORBIDDEN',403);
 return db.prepare(`SELECT ${columns} FROM connections WHERE organization_id=? AND id=? AND ${ownerCheck}`).bind(org,id,identity.userId,org).first();
}
/** Removes the stored credential only; provider-side token revocation remains pending. */
export async function disconnectConnection(db,identity,org,id){
 await requireMember(db,identity,org,true);if(typeof id!=='string'||!safe.test(id))fail('NOT_FOUND',404);
 const result=await db.batch([
  db.prepare(`UPDATE connections SET encrypted_credentials=NULL,status='disconnected' WHERE organization_id=? AND id=? AND status!='disconnected' AND ${ownerCheck}`).bind(org,id,identity.userId,org),
  db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'connection.disconnected','connection',id FROM connections WHERE organization_id=? AND id=? AND changes()>0").bind(crypto.randomUUID(),org,identity.userId,org,id),
  db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT lower(hex(randomblob(16))),?,?, 'destination.invalidated','destination',id FROM destinations WHERE organization_id=? AND connection_id=? AND enabled=1 AND changes()>0").bind(org,identity.userId,org,id),
  db.prepare('UPDATE destinations SET enabled=0,verified_at=NULL WHERE organization_id=? AND connection_id=? AND enabled=1').bind(org,id)
 ]);
 const item=await db.prepare(`SELECT ${columns} FROM connections WHERE organization_id=? AND id=? AND ${ownerCheck}`).bind(org,id,identity.userId,org).first();
 if(!item)fail('NOT_FOUND',404);return item;
}

/** Re-encrypt organization credentials with the active key. Old keys remain
 * available to resolveKey until every record has been rotated and verified. */
export async function rotateConnectionCredentials(db,identity,org,keyring){
 await requireMember(db,identity,org,true);
 if(!keyring||typeof keyring.activeId!=='string'||typeof keyring.keys!=='object'||!keyring.keys)fail('KEYRING_NOT_CONFIGURED',503);
 const rows=await db.prepare("SELECT id,provider,encrypted_credentials FROM connections WHERE organization_id=? AND encrypted_credentials IS NOT NULL AND status!='disconnected' ORDER BY id").bind(org).all();
 const resolveKey=async id=>keyring.keys[id];
 const changes=[];
 for(const row of rows.results){
  const context={organizationId:org,connectionId:row.id,provider:row.provider};
  const record=JSON.parse(row.encrypted_credentials);
  // Fail closed on missing old keys and do not rewrite records already current.
  if(record.keyId===keyring.activeId)continue;
  const replacement=await rotateCredential(record,context,resolveKey,{keyId:keyring.activeId,secret:keyring.keys[keyring.activeId]});
  changes.push({row,context,replacement});
 }
 if(!changes.length)return {rotated:0,skipped:rows.results.length};
 const statements=[];
 for(const {row,replacement} of changes){
  statements.push(db.prepare(`UPDATE connections SET encrypted_credentials=? WHERE organization_id=? AND id=? AND encrypted_credentials=? AND ${ownerCheck}`).bind(JSON.stringify(replacement),org,row.id,row.encrypted_credentials,identity.userId,org));
  statements.push(db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'connection.credential_rotated','connection',? WHERE changes()>0").bind(crypto.randomUUID(),org,identity.userId,row.id));
 }
 const results=await db.batch(statements);
 const rotated=changes.reduce((n,_,i)=>n+(results[i*2]?.meta?.changes||0),0);
 return {rotated,skipped:rows.results.length-changes.length,conflicts:changes.length-rotated};
}

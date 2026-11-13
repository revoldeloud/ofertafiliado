import {DomainError} from './campaigns.mjs';
import {decryptCredential} from './credential-vault.mjs';

const fail=(code,status)=>{throw new DomainError(code,status)};
const safe=/^[A-Za-z0-9_-]{1,128}$/;
const columns='id,channel,external_id,verified_at,enabled,connection_id,created_at';
const ownerCheck="EXISTS (SELECT 1 FROM memberships WHERE user_id=? AND organization_id=? AND role='owner')";

async function owner(db,identity,org){
 if(!identity?.userId)fail('UNAUTHORIZED',401);
 if(typeof org!=='string'||!safe.test(org))fail('NOT_FOUND',404);
 const row=await db.prepare('SELECT role FROM memberships WHERE user_id=? AND organization_id=?').bind(identity.userId,org).first();
 if(!row)fail('NOT_FOUND',404);if(row.role!=='owner')fail('FORBIDDEN',403);
}

export async function listDestinations(db,identity,org){
 await owner(db,identity,org);
 return (await db.prepare(`SELECT ${columns} FROM destinations WHERE organization_id=? AND EXISTS(SELECT 1 FROM memberships WHERE user_id=? AND organization_id=? AND role='owner') ORDER BY created_at DESC,id`).bind(org,identity.userId,org).all()).results;
}

/** Proves bot access before enabling a destination. Credentials never leave the server. */
export async function verifyAndSaveDestination(db,identity,org,{connectionId,chatId}={},keyring,verify){
 await owner(db,identity,org);
 if(!safe.test(connectionId||'')||typeof chatId!=='string'||!chatId||chatId.length>128||typeof verify!=='function')fail('INVALID_DESTINATION',400);
 if(!keyring||typeof keyring.activeId!=='string'||!keyring.keys?.[keyring.activeId])fail('KEYRING_NOT_CONFIGURED',503);
 const connection=await db.prepare("SELECT id,provider,encrypted_credentials,status FROM connections WHERE id=? AND organization_id=? AND status!='disconnected'").bind(connectionId,org).first();
 if(!connection||connection.provider!=='telegram'||!connection.encrypted_credentials)fail('CONNECTION_NOT_FOUND',404);
 const record=JSON.parse(connection.encrypted_credentials);
 const token=await decryptCredential(record,{organizationId:org,connectionId,provider:'telegram'},async id=>keyring.keys[id]);
 let remote;
 try{remote=await verify({token,chatId})}catch(error){
  const code=error?.code;
  if(code==='INVALID_CREDENTIAL')fail('INVALID_CREDENTIAL',422);
  if(code==='INVALID_DESTINATION'||code==='DESTINATION_PERMISSION_REQUIRED')fail(code,422);
  if(code==='RATE_LIMITED')fail('PROVIDER_RATE_LIMITED',429);
  fail('PROVIDER_UNAVAILABLE',502);
 }
 if(!remote||String(remote.chatId)!==chatId)fail('DESTINATION_VERIFICATION_FAILED',502);
 const id=crypto.randomUUID();
 const result=await db.batch([
  db.prepare(`INSERT INTO destinations(id,organization_id,channel,external_id,verified_at,enabled,connection_id) SELECT ?,?, 'telegram', ?, CURRENT_TIMESTAMP,1,? WHERE ${ownerCheck} AND EXISTS(SELECT 1 FROM connections WHERE id=? AND organization_id=? AND provider='telegram' AND status!='disconnected' AND encrypted_credentials IS NOT NULL) ON CONFLICT(organization_id,channel,external_id) DO UPDATE SET verified_at=CURRENT_TIMESTAMP,enabled=1,connection_id=excluded.connection_id`).bind(id,org,chatId,connectionId,identity.userId,org,connectionId,org),
  db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'destination.verified','destination',id FROM destinations WHERE organization_id=? AND channel='telegram' AND external_id=? AND changes()>0").bind(crypto.randomUUID(),org,identity.userId,org,chatId),
  db.prepare("UPDATE connections SET status='verified' WHERE id=? AND organization_id=? AND status!='disconnected' AND encrypted_credentials IS NOT NULL AND "+ownerCheck).bind(connectionId,org,identity.userId,org)
 ]);
 if(!result[0].meta.changes)fail('CONNECTION_NOT_FOUND',409);
 return db.prepare(`SELECT ${columns} FROM destinations WHERE organization_id=? AND channel='telegram' AND external_id=?`).bind(org,chatId).first();
}

export async function disableDestination(db,identity,org,id){
 await owner(db,identity,org);if(!safe.test(id||''))fail('NOT_FOUND',404);
 const result=await db.batch([
  db.prepare(`UPDATE destinations SET enabled=0,verified_at=NULL WHERE id=? AND organization_id=? AND ${ownerCheck}`).bind(id,org,identity.userId,org),
  db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'destination.disabled','destination',id FROM destinations WHERE id=? AND organization_id=? AND changes()>0").bind(crypto.randomUUID(),org,identity.userId,id,org)
 ]);
 if(!result[0].meta.changes)fail('NOT_FOUND',404);
 return {id,enabled:false};
}

import {DomainError} from './campaigns.mjs';
import {readJson} from './campaign-http.mjs';
import {createConnection,disconnectConnection,listConnections,rotateConnectionCredentials} from './connections.mjs';
import {authenticateSession} from './identity.mjs';

const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
const segment=/^[A-Za-z0-9_-]{1,128}$/;

function keyring(env){
 if(typeof env.CREDENTIAL_ACTIVE_KEY_ID!=='string'||!segment.test(env.CREDENTIAL_ACTIVE_KEY_ID)||typeof env.CREDENTIAL_ACTIVE_KEY!=='string')return null;
 const keys=Object.create(null);keys[env.CREDENTIAL_ACTIVE_KEY_ID]=env.CREDENTIAL_ACTIVE_KEY;
 if(Boolean(env.CREDENTIAL_PREVIOUS_KEY_ID)!==Boolean(env.CREDENTIAL_PREVIOUS_KEY))return null;
 if(env.CREDENTIAL_PREVIOUS_KEY_ID){if(!segment.test(env.CREDENTIAL_PREVIOUS_KEY_ID)||env.CREDENTIAL_PREVIOUS_KEY_ID===env.CREDENTIAL_ACTIVE_KEY_ID)return null;keys[env.CREDENTIAL_PREVIOUS_KEY_ID]=env.CREDENTIAL_PREVIOUS_KEY;}
 return {activeId:env.CREDENTIAL_ACTIVE_KEY_ID,keys,keyId:env.CREDENTIAL_ACTIVE_KEY_ID,secret:env.CREDENTIAL_ACTIVE_KEY};
}

/** Connection routes require a verified session, same-origin mutations and
 * Worker secret bindings. Credential values are accepted only server-side. */
export function createConnectionHandler({authenticate=authenticateSession,allowedOrigin}={}){
 return async(request,env)=>{
  try{
   if(typeof authenticate!=='function'||!allowedOrigin||!env?.DB)return reply({code:'NOT_CONFIGURED'},503);
   let origin;try{const u=new URL(allowedOrigin);if(u.protocol!=='https:'||u.origin!==allowedOrigin)throw Error();origin=u.origin}catch{return reply({code:'NOT_CONFIGURED'},503)}
   const parts=new URL(request.url).pathname.split('/');
   if(parts.length<5||parts[1]!=='v1'||parts[2]!=='organizations'||parts[4]!=='connections'||!segment.test(parts[3]))return reply({code:'NOT_FOUND'},404);
   const org=parts[3],collection=parts.length===5,rotation=parts.length===6&&parts[5]==='rotate-credentials',item=parts.length===6&&segment.test(parts[5]);
   if(!collection&&!rotation&&!item)return reply({code:'NOT_FOUND'},404);
   const allowed=(collection&&['GET','POST'].includes(request.method))||(rotation&&request.method==='POST')||(item&&request.method==='DELETE');
   if(!allowed)return reply({code:'METHOD_NOT_ALLOWED'},405);
   if(request.method!=='GET'&&request.headers.get('origin')!==origin)return reply({code:'INVALID_ORIGIN'},403);
   const identity=await authenticate(request,env);if(!identity?.userId)return reply({code:'UNAUTHORIZED'},401);
   if(collection&&request.method==='GET')return reply({items:await listConnections(env.DB,identity,org)});
   if(collection){const keys=keyring(env);if(!keys)return reply({code:'KEYRING_NOT_CONFIGURED'},503);const body=await readJson(request);return reply({item:await createConnection(env.DB,identity,org,body,keys)},201)}
   if(rotation){const keys=keyring(env);if(!keys)return reply({code:'KEYRING_NOT_CONFIGURED'},503);return reply(await rotateConnectionCredentials(env.DB,identity,org,keys))}
   return reply({item:await disconnectConnection(env.DB,identity,org,parts[5])});
  }catch(error){if(error instanceof DomainError)return reply({code:error.code},error.status);return reply({code:'SERVER_ERROR'},500)}
 };
}

import {DomainError} from './campaigns.mjs';
import {readJson} from './campaign-http.mjs';
import {disableDestination,listDestinations,verifyAndSaveDestination} from './destinations.mjs';
import {createTelegramAdapter,TelegramProviderError} from './telegram-adapter.mjs';
import {authenticateSession} from './identity.mjs';

const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
const segment=/^[A-Za-z0-9_-]{1,128}$/;

function keyring(env){
 if(typeof env.CREDENTIAL_ACTIVE_KEY_ID!=='string'||!segment.test(env.CREDENTIAL_ACTIVE_KEY_ID)||typeof env.CREDENTIAL_ACTIVE_KEY!=='string')return null;
 const keys=Object.create(null);keys[env.CREDENTIAL_ACTIVE_KEY_ID]=env.CREDENTIAL_ACTIVE_KEY;
 if(Boolean(env.CREDENTIAL_PREVIOUS_KEY_ID)!==Boolean(env.CREDENTIAL_PREVIOUS_KEY))return null;
 if(env.CREDENTIAL_PREVIOUS_KEY_ID){if(!segment.test(env.CREDENTIAL_PREVIOUS_KEY_ID)||env.CREDENTIAL_PREVIOUS_KEY_ID===env.CREDENTIAL_ACTIVE_KEY_ID)return null;keys[env.CREDENTIAL_PREVIOUS_KEY_ID]=env.CREDENTIAL_PREVIOUS_KEY;}
 return {activeId:env.CREDENTIAL_ACTIVE_KEY_ID,keys};
}

/** Destination mutations verify Bot API rights before persisting the verified state. */
export function createDestinationHandler({authenticate=authenticateSession,allowedOrigin,telegram=createTelegramAdapter()}={}){
 return async(request,env)=>{
  try{
   if(typeof authenticate!=='function'||!allowedOrigin||!env?.DB)return reply({code:'NOT_CONFIGURED'},503);
   let origin;try{const u=new URL(allowedOrigin);if(u.protocol!=='https:'||u.origin!==allowedOrigin)throw Error();origin=u.origin}catch{return reply({code:'NOT_CONFIGURED'},503)}
   const parts=new URL(request.url).pathname.split('/');
   if(parts.length<5||parts[1]!=='v1'||parts[2]!=='organizations'||parts[4]!=='destinations'||!segment.test(parts[3]))return reply({code:'NOT_FOUND'},404);
   const org=parts[3],collection=parts.length===5,verify=parts.length===6&&parts[5]==='verify',item=parts.length===6&&segment.test(parts[5]);
   if(!collection&&!verify&&!item)return reply({code:'NOT_FOUND'},404);
   if(!((collection&&request.method==='GET')||(verify&&request.method==='POST')||(item&&request.method==='DELETE')))return reply({code:'METHOD_NOT_ALLOWED'},405);
   if(request.method!=='GET'&&request.headers.get('origin')!==origin)return reply({code:'INVALID_ORIGIN'},403);
   const identity=await authenticate(request,env);if(!identity?.userId)return reply({code:'UNAUTHORIZED'},401);
   if(collection)return reply({items:await listDestinations(env.DB,identity,org)});
   if(verify){
    const keys=keyring(env);if(!keys)return reply({code:'KEYRING_NOT_CONFIGURED'},503);
    const body=await readJson(request);
    const item=await verifyAndSaveDestination(env.DB,identity,org,body,keys,(input)=>telegram.verifyDestination(input));
    return reply({item},201);
   }
   return reply({item:await disableDestination(env.DB,identity,org,parts[5])});
  }catch(error){
   if(error instanceof DomainError)return reply({code:error.code},error.status);
   if(error instanceof TelegramProviderError)return reply({code:error.code},error.code==='RATE_LIMITED'?429:502);
   return reply({code:'SERVER_ERROR'},500);
  }
 };
}

import {DomainError} from './campaigns.mjs';
import {readJson} from './campaign-http.mjs';
import {createInvitation} from './invitations.mjs';
import {authenticateSession} from './identity.mjs';

const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
const segment=/^[A-Za-z0-9_-]{1,128}$/;

/** Invitations are issued only by an authenticated organization owner. */
export function createInvitationHandler({authenticate=authenticateSession,allowedOrigin}={}){
 return async(request,env)=>{
  try{
   if(typeof authenticate!=='function'||!allowedOrigin||!env?.DB)return reply({code:'NOT_CONFIGURED'},503);
   let origin;try{const u=new URL(allowedOrigin);if(u.protocol!=='https:'||u.origin!==allowedOrigin)throw Error();origin=u.origin}catch{return reply({code:'NOT_CONFIGURED'},503)}
   const parts=new URL(request.url).pathname.split('/');
   if(parts.length!==5||parts[1]!=='v1'||parts[2]!=='organizations'||!segment.test(parts[3])||parts[4]!=='invitations')return reply({code:'NOT_FOUND'},404);
   if(request.method!=='POST')return reply({code:'METHOD_NOT_ALLOWED'},405);
   if(request.headers.get('origin')!==origin)return reply({code:'INVALID_ORIGIN'},403);
   const identity=await authenticate(request,env);if(!identity?.userId)return reply({code:'UNAUTHORIZED'},401);
   return reply({invitation:await createInvitation(env.DB,identity,parts[3],await readJson(request))},201);
  }catch(error){if(error instanceof DomainError)return reply({code:error.code},error.status);return reply({code:'SERVER_ERROR'},500)}
 };
}

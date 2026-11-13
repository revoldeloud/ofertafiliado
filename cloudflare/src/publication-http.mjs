import {DomainError} from './campaigns.mjs';
import {readJson} from './campaign-http.mjs';
import {authenticateSession} from './identity.mjs';
import {approvePublicationJob,cancelPublicationJob,createPublicationJob,listPublicationJobs} from './publications.mjs';
const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
const segment=/^[A-Za-z0-9_-]{1,128}$/;
export function createPublicationHandler({authenticate=authenticateSession,allowedOrigin}={}){
 return async(request,env)=>{
  try{
   if(typeof authenticate!=='function'||!allowedOrigin||!env?.DB)return reply({code:'NOT_CONFIGURED'},503);
   let origin;try{const u=new URL(allowedOrigin);if(u.protocol!=='https:'||u.origin!==allowedOrigin)throw Error();origin=u.origin}catch{return reply({code:'NOT_CONFIGURED'},503)}
   const parts=new URL(request.url).pathname.split('/');
   if(parts.length<5||parts[1]!=='v1'||parts[2]!=='organizations'||parts[4]!=='publications'||!segment.test(parts[3]))return reply({code:'NOT_FOUND'},404);
   const org=parts[3],collection=parts.length===5,action=parts.length===7&&segment.test(parts[5])&&['approve','cancel'].includes(parts[6]);
   if(!collection&&!action)return reply({code:'NOT_FOUND'},404);
   if(!((collection&&['GET','POST'].includes(request.method))||(action&&request.method==='POST')))return reply({code:'METHOD_NOT_ALLOWED'},405);
   if(request.method!=='GET'&&request.headers.get('origin')!==origin)return reply({code:'INVALID_ORIGIN'},403);
   const identity=await authenticate(request,env);if(!identity?.userId)return reply({code:'UNAUTHORIZED'},401);
   if(collection&&request.method==='GET')return reply({items:await listPublicationJobs(env.DB,identity,org)});
   if(collection)return reply({item:await createPublicationJob(env.DB,identity,org,await readJson(request))},201);
   const job=parts[5];return reply({item:parts[6]==='approve'?await approvePublicationJob(env.DB,identity,org,job):await cancelPublicationJob(env.DB,identity,org,job)});
  }catch(error){if(error instanceof DomainError)return reply({code:error.code},error.status);return reply({code:'SERVER_ERROR'},500)}
 };
}

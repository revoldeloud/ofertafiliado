import {DomainError} from './campaigns.mjs';
import {readJson} from './campaign-http.mjs';
import {authenticateSession} from './identity.mjs';
import {createSearchRule,deleteSearchRule,listSearchRules,updateSearchRule} from './search-rules.mjs';
const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
const segment=/^[A-Za-z0-9_-]{1,128}$/;
export function createSearchRuleHandler({authenticate=authenticateSession,allowedOrigin}={}){
 return async(request,env)=>{
  try{
   if(typeof authenticate!=='function'||!allowedOrigin||!env?.DB)return reply({code:'NOT_CONFIGURED'},503);
   let origin;try{const u=new URL(allowedOrigin);if(u.protocol!=='https:'||u.origin!==allowedOrigin)throw Error();origin=u.origin}catch{return reply({code:'NOT_CONFIGURED'},503)}
   const parts=new URL(request.url).pathname.split('/');
   if(parts.length<5||parts[1]!=='v1'||parts[2]!=='organizations'||parts[4]!=='search-rules'||!segment.test(parts[3]))return reply({code:'NOT_FOUND'},404);
   const org=parts[3],collection=parts.length===5,item=parts.length===6&&segment.test(parts[5]);
   if(!collection&&!item)return reply({code:'NOT_FOUND'},404);
   const allowed=(collection&&['GET','POST'].includes(request.method))||(item&&['PUT','DELETE'].includes(request.method));
   if(!allowed)return reply({code:'METHOD_NOT_ALLOWED'},405);
   if(request.method!=='GET'&&request.headers.get('origin')!==origin)return reply({code:'INVALID_ORIGIN'},403);
   const identity=await authenticate(request,env);if(!identity?.userId)return reply({code:'UNAUTHORIZED'},401);
   if(collection&&request.method==='GET')return reply({items:await listSearchRules(env.DB,identity,org)});
   if(collection)return reply({item:await createSearchRule(env.DB,identity,org,await readJson(request))},201);
   if(request.method==='PUT')return reply({item:await updateSearchRule(env.DB,identity,org,parts[5],await readJson(request))});
   return reply({item:await deleteSearchRule(env.DB,identity,org,parts[5])});
  }catch(error){if(error instanceof DomainError)return reply({code:error.code},error.status);return reply({code:'SERVER_ERROR'},500)}
 };
}

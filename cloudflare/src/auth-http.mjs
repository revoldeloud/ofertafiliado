import {DomainError} from './campaigns.mjs';
import {readJson} from './campaign-http.mjs';
import {authenticateSession,issueSession,revokeSession} from './identity.mjs';
const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const reply=(body,status=200,cookie)=>new Response(JSON.stringify(body),{status,headers:{...headers,...(cookie?{'set-cookie':cookie}:{})}});
export function createAuthHandler({verifyIdentity,allowedOrigin}={}) {
  return async(request,env)=>{
    try {
      if(typeof verifyIdentity!=='function'||!env?.DB||!allowedOrigin) return reply({code:'NOT_CONFIGURED'},503);
      let origin;try{const u=new URL(allowedOrigin);if(u.protocol!=='https:'||u.origin!==allowedOrigin)throw Error();origin=u.origin}catch{return reply({code:'NOT_CONFIGURED'},503)}
      const path=new URL(request.url).pathname;
      if(!['/v1/auth/google','/v1/auth/logout','/v1/auth/me'].includes(path))return reply({code:'NOT_FOUND'},404);
      if((path==='/v1/auth/me'&&request.method!=='GET')||(path!=='/v1/auth/me'&&request.method!=='POST'))return reply({code:'METHOD_NOT_ALLOWED'},405);
      if(request.method==='POST'&&request.headers.get('origin')!==origin)return reply({code:'INVALID_ORIGIN'},403);
      if(path==='/v1/auth/google'){
        const body=await readJson(request);const identity=await verifyIdentity(body?.credential);
        if(!identity)return reply({code:'UNAUTHORIZED'},401);
        const cookie=await issueSession(env.DB,identity,body?.invitation_token);
        if(!cookie)return reply({code:'ACCESS_NOT_PROVISIONED'},403);
        return reply({ok:true},200,cookie);
      }
      if(path==='/v1/auth/logout') return reply({ok:true},200,await revokeSession(request,env.DB));
      const identity=await authenticateSession(request,env);
      if(!identity)return reply({code:'UNAUTHORIZED'},401);
      const orgs=await env.DB.prepare('SELECT o.id,o.name,m.role FROM memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=? ORDER BY o.name,o.id').bind(identity.userId).all();
      return reply({user_id:identity.userId,organizations:orgs.results});
    } catch(error) {if(error instanceof DomainError)return reply({code:error.code},error.status);return reply({code:'SERVER_ERROR'},500)}
  };
}

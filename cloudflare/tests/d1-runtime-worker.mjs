// Ephemeral smoke-test Worker. Deploy only with an isolated D1 database and a
// randomly named Worker, then disable and delete it immediately after the run.
import {createConnectionHandler} from '../src/connection-http.mjs';

const encode=bytes=>{let s='';for(const b of bytes)s+=String.fromCharCode(b);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
const key=()=>encode(crypto.getRandomValues(new Uint8Array(32)));
const request=(path,method,origin,body)=>new Request(`https://runtime-check.invalid${path}`,{method,headers:{origin,'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});

export default {async fetch(requestValue,env){
 const url=new URL(requestValue.url);
 if(url.pathname!=='/__runtime_check'||requestValue.method!=='GET')return new Response('Not found',{status:404});
 const suffix=crypto.randomUUID().replaceAll('-',''),org=`test_${suffix}`,user=`testu_${suffix}`,otherOrg=`other_${suffix}`,otherUser=`othu_${suffix}`;
 const check={seeded:false,created:false,metadataOnly:false,tenantDenied:false,rotated:false,audited:false,disconnected:false,cleaned:false};
 try{
  await env.DB.batch([
   env.DB.prepare('INSERT INTO organizations(id,name) VALUES(?,?)').bind(org,'Temporary runtime test'),
   env.DB.prepare('INSERT INTO organizations(id,name) VALUES(?,?)').bind(otherOrg,'Temporary runtime test 2'),
   env.DB.prepare('INSERT INTO users(id,email,password_hash) VALUES(?,?,?)').bind(user,`${user}@example.invalid`,'test-only'),
   env.DB.prepare('INSERT INTO users(id,email,password_hash) VALUES(?,?,?)').bind(otherUser,`${otherUser}@example.invalid`,'test-only'),
   env.DB.prepare("INSERT INTO memberships(user_id,organization_id,role) VALUES(?,?,'owner')").bind(user,org),
   env.DB.prepare("INSERT INTO memberships(user_id,organization_id,role) VALUES(?,?,'owner')").bind(otherUser,otherOrg)
  ]);check.seeded=true;
  let currentUser=user;
  const handler=createConnectionHandler({allowedOrigin:'https://runtime-check.invalid',authenticate:async()=>({userId:currentUser})});
  const testEnv={...env,CREDENTIAL_ACTIVE_KEY_ID:'test-old',CREDENTIAL_ACTIVE_KEY:key()};
  const base=`/v1/organizations/${org}/connections`,origin='https://runtime-check.invalid';
  let response=await handler(request(base,'POST',origin,{provider:'telegram',credential:'dummy-test-credential'}),testEnv);
  if(response.status!==201)throw Error(`create_${response.status}`);const created=await response.json();const connectionId=created.item.id;check.created=true;
  response=await handler(request(base,'GET',origin),testEnv);const listed=await response.json();check.metadataOnly=response.status===200&&!JSON.stringify(listed).includes('ciphertext')&&!JSON.stringify(listed).includes('dummy-test-credential');
  currentUser=otherUser;response=await handler(request(base,'GET',origin),testEnv);check.tenantDenied=response.status===404;currentUser=user;
  testEnv.CREDENTIAL_PREVIOUS_KEY_ID='test-old';testEnv.CREDENTIAL_PREVIOUS_KEY=testEnv.CREDENTIAL_ACTIVE_KEY;testEnv.CREDENTIAL_ACTIVE_KEY_ID='test-active';testEnv.CREDENTIAL_ACTIVE_KEY=key();
  response=await handler(request(`${base}/rotate-credentials`,'POST',origin),testEnv);const rotated=await response.json();
  const stored=await env.DB.prepare('SELECT encrypted_credentials FROM connections WHERE organization_id=? AND id=?').bind(org,connectionId).first();
  check.rotated=response.status===200&&rotated.rotated===1&&JSON.parse(stored.encrypted_credentials).keyId==='test-active';
  check.audited=Number((await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE organization_id=? AND action='connection.credential_rotated'").bind(org).first()).n)===1;
  response=await handler(request(`${base}/${connectionId}`,'DELETE',origin),testEnv);check.disconnected=response.status===200&&(await response.json()).item.status==='disconnected';
 }catch(error){check.error=String(error?.message||'runtime_check_failed').slice(0,100)}
 finally{
  await env.DB.batch([
   env.DB.prepare('DELETE FROM audit_events WHERE organization_id=?').bind(org),
   env.DB.prepare('DELETE FROM connections WHERE organization_id=?').bind(org),
   env.DB.prepare("DELETE FROM memberships WHERE organization_id IN (?,?)").bind(org,otherOrg),
   env.DB.prepare('DELETE FROM users WHERE id IN (?,?)').bind(user,otherUser),
   env.DB.prepare('DELETE FROM organizations WHERE id IN (?,?)').bind(org,otherOrg)
  ]);check.cleaned=true;
 }
 return Response.json({ok:Object.values(check).every(value=>value===true),checks:check},{headers:{'cache-control':'no-store'}});
}};

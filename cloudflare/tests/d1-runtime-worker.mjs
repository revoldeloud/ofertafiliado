// Ephemeral smoke-test Worker. Deploy only with an isolated D1 database and a
// randomly named Worker, then disable and delete it immediately after the run.
import {createConnectionHandler} from '../src/connection-http.mjs';
import {createInvitationHandler} from '../src/invitation-http.mjs';
import {createAuthHandler} from '../src/auth-http.mjs';
import {createSearchRuleHandler} from '../src/search-rule-http.mjs';

const encode=bytes=>{let s='';for(const b of bytes)s+=String.fromCharCode(b);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
const key=()=>encode(crypto.getRandomValues(new Uint8Array(32)));
const request=(path,method,origin,body)=>new Request(`https://runtime-check.invalid${path}`,{method,headers:{origin,'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});

export default {async fetch(requestValue,env){
 const url=new URL(requestValue.url);
 if(url.pathname!=='/__runtime_check'||requestValue.method!=='GET')return new Response('Not found',{status:404});
 const suffix=crypto.randomUUID().replaceAll('-',''),org=`test_${suffix}`,user=`testu_${suffix}`,otherOrg=`other_${suffix}`,otherUser=`othu_${suffix}`,testEmail=`invite_${suffix}@example.invalid`;
 let invitedUser=null;
 const check={seeded:false,created:false,metadataOnly:false,tenantDenied:false,rotated:false,audited:false,disconnected:false,searchRuleCreated:false,searchRuleIsolated:false,searchRuleUpdated:false,searchRuleDeleted:false,invitationCreated:false,invitationRedeemed:false,wrongEmailDenied:false,identityMapped:false,cleaned:false};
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
  const ruleHandler=createSearchRuleHandler({allowedOrigin:origin,authenticate:async()=>({userId:user})});
  const rulePath=`/v1/organizations/${org}/search-rules`,ruleBody={marketplace:'shopee',niche:'Casa',keywords:['cafe'],minPrice:10,maxPrice:500};
  response=await ruleHandler(request(rulePath,'POST',origin,ruleBody),testEnv);if(response.status!==201)throw Error(`search_rule_create_${response.status}`);const rule=(await response.json()).item;
  response=await ruleHandler(request(rulePath,'GET',origin),testEnv);check.searchRuleCreated=response.status===200&&(await response.json()).items.some(item=>item.id===rule.id);
  currentUser=otherUser;response=await ruleHandler(request(rulePath,'GET',origin),testEnv);check.searchRuleIsolated=response.status===404;currentUser=user;
  response=await ruleHandler(request(`${rulePath}/${rule.id}`,'PUT',origin,{...ruleBody,enabled:false}),testEnv);check.searchRuleUpdated=response.status===200&&(await response.json()).item.enabled===false;
  response=await ruleHandler(request(`${rulePath}/${rule.id}`,'DELETE',origin),testEnv);check.searchRuleDeleted=response.status===200&&(await response.json()).item.deleted===true;
  check.audited=check.audited&&Number((await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE organization_id=? AND resource_type='search_rule'").bind(org).first()).n)===3;
  const inviteHandler=createInvitationHandler({allowedOrigin:origin,authenticate:async()=>({userId:user})});
  const inviteResponse=await inviteHandler(request(`/v1/organizations/${org}/invitations`,'POST',origin,{email:testEmail,role:'operator'}),testEnv);
  if(inviteResponse.status!==201)throw Error(`invite_${inviteResponse.status}`);const invitation=(await inviteResponse.json()).invitation;check.invitationCreated=invitation.token.length===64;
  const identities={fresh:{issuer:'https://accounts.google.com',subject:`google_${suffix}`,email:testEmail,emailVerified:true},wrong:{issuer:'https://accounts.google.com',subject:`wrong_${suffix}`,email:`wrong_${suffix}@example.invalid`,emailVerified:true}};
  const authHandler=createAuthHandler({allowedOrigin:origin,verifyIdentity:async(value)=>identities[value]||null});
  response=await authHandler(request('/v1/auth/google','POST',origin,{credential:'wrong',invitation_token:invitation.token}),testEnv);check.wrongEmailDenied=response.status===403;
  response=await authHandler(request('/v1/auth/google','POST',origin,{credential:'fresh',invitation_token:invitation.token}),testEnv);
  if(response.status!==200)throw Error(`redeem_${response.status}`);check.invitationRedeemed=true;
  const sessionCookie=response.headers.get('set-cookie');response=await authHandler(new Request('https://runtime-check.invalid/v1/auth/me',{headers:{cookie:sessionCookie}}),testEnv);
  if(response.status!==200)throw Error(`session_${response.status}`);const session=await response.json();invitedUser=session.user_id;
  check.identityMapped=Number((await env.DB.prepare('SELECT COUNT(*) AS n FROM federated_identities WHERE issuer=? AND subject=? AND user_id=?').bind(identities.fresh.issuer,identities.fresh.subject,invitedUser).first()).n)===1&&Number((await env.DB.prepare('SELECT COUNT(*) AS n FROM memberships WHERE user_id=? AND organization_id=? AND role=?').bind(invitedUser,org,'operator').first()).n)===1;
  check.audited=check.audited&&Number((await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE organization_id=? AND action='invitation.accepted'").bind(org).first()).n)===1;
 }catch(error){check.error=String(error?.message||'runtime_check_failed').slice(0,100)}
 finally{
  await env.DB.batch([
   env.DB.prepare('DELETE FROM audit_events WHERE organization_id=?').bind(org),
   env.DB.prepare('DELETE FROM secure_sessions WHERE user_id IN (?,?,?)').bind(user,otherUser,invitedUser||'none'),
   env.DB.prepare('DELETE FROM federated_identities WHERE user_id IN (?,?,?)').bind(user,otherUser,invitedUser||'none'),
   env.DB.prepare('DELETE FROM identity_invitations WHERE organization_id IN (?,?)').bind(org,otherOrg),
   env.DB.prepare('DELETE FROM search_rules WHERE organization_id IN (?,?)').bind(org,otherOrg),
   env.DB.prepare('DELETE FROM connections WHERE organization_id=?').bind(org),
   env.DB.prepare("DELETE FROM memberships WHERE organization_id IN (?,?)").bind(org,otherOrg),
   env.DB.prepare('DELETE FROM users WHERE id IN (?,?,?)').bind(user,otherUser,invitedUser||'none'),
   env.DB.prepare('DELETE FROM organizations WHERE id IN (?,?)').bind(org,otherOrg)
  ]);check.cleaned=true;
 }
 return Response.json({ok:Object.values(check).every(value=>value===true),checks:check},{headers:{'cache-control':'no-store'}});
}};

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {generateKeyPair, exportJWK, createLocalJWKSet, SignJWT} from 'jose';
import {createGoogleVerifier,issueSession,authenticateSession,revokeSession} from '../src/identity.mjs';
const pair=await generateKeyPair('RS256');const pub=await exportJWK(pair.publicKey);pub.kid='test-key';const keys=createLocalJWKSet({keys:[pub]});
const sign=(aud='client',iss='https://accounts.google.com',exp='5m')=>new SignJWT({}).setProtectedHeader({alg:'RS256',kid:'test-key'}).setIssuer(iss).setAudience(aud).setSubject('google-subject').setIssuedAt().setExpirationTime(exp).sign(pair.privateKey);
function dbFixture(){const raw=new DatabaseSync(':memory:');raw.exec(readFileSync(new URL('../recovered/schema-snapshot.sql',import.meta.url),'utf8'));raw.exec(readFileSync(new URL('../migrations/0001_federated_identity.sql',import.meta.url),'utf8'));raw.exec("INSERT INTO users(id,email,password_hash) VALUES('u','u@example.test','unused'); INSERT INTO federated_identities(issuer,subject,user_id) VALUES('https://accounts.google.com','google-subject','u');");return {raw,db:{prepare(q){return {bind(...v){this.v=v;return this},async first(){return raw.prepare(q).get(...(this.v||[]))||null},async run(){return raw.prepare(q).run(...(this.v||[]))}}}}};}
const req=cookie=>new Request('https://app.example.test/',{headers:cookie?{cookie}:{}});
test('verifica assinatura, emissor, audiência e expiração',async()=>{const verify=createGoogleVerifier('client',keys);assert.deepEqual(await verify(await sign()),{issuer:'https://accounts.google.com',subject:'google-subject'});assert.equal(await verify(await sign('other')),null);assert.equal(await verify(await sign('client','https://evil.example')),null);assert.equal(await verify(await sign('client','https://accounts.google.com','-5m')),null);assert.equal(await verify('abc'),null)});
test('sessão exige vínculo explícito e armazena somente hash; expira e revoga',async()=>{const {raw,db}=dbFixture();assert.equal(await issueSession(db,{issuer:'https://accounts.google.com',subject:'another'}),null);const cookie=await issueSession(db,{issuer:'https://accounts.google.com',subject:'google-subject'});assert.match(cookie,/Secure; HttpOnly; SameSite=Strict/);const token=cookie.split(';')[0].split('=')[1];assert.notEqual(raw.prepare('SELECT token_hash FROM secure_sessions').get().token_hash,token);assert.deepEqual(await authenticateSession(req(cookie),{DB:db}),{userId:'u'});assert.equal(await authenticateSession(req(cookie+'; '+cookie),{DB:db}),null);assert.match(await revokeSession(req(cookie),db),/Max-Age=0/);assert.equal(await authenticateSession(req(cookie),{DB:db}),null);const c2=await issueSession(db,{issuer:'https://accounts.google.com',subject:'google-subject'});raw.exec("UPDATE secure_sessions SET expires_at=datetime('now','-1 second')");assert.equal(await authenticateSession(req(c2),{DB:db}),null)});

test('fluxo HTTP exige origem válida e vínculo; sessão é encerrada',async()=>{
 const {createAuthHandler}=await import('../src/auth-http.mjs'); const {raw,db}=dbFixture();raw.exec("INSERT INTO organizations(id,name) VALUES('org','Minha operação'); INSERT INTO memberships VALUES('u','org','owner');");
 db.prepare=((old)=>q=>{const s=old(q);s.all=async()=>({results:raw.prepare(q).all(...(s.v||[]))});return s})(db.prepare.bind(db));
 const origin='https://app.example.test';const handler=createAuthHandler({allowedOrigin:origin,verifyIdentity:createGoogleVerifier('client',keys)});const request=(path,options={})=>new Request(origin+path,options);
 let r=await handler(request('/v1/auth/google',{method:'POST',headers:{origin:'https://evil.example','content-type':'application/json'},body:'{}'}),{DB:db});assert.equal(r.status,403);
 r=await handler(request('/v1/auth/google',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({credential:await sign()})}),{DB:db});assert.equal(r.status,200);const cookie=r.headers.get('set-cookie');assert.match(cookie,/HttpOnly/);
 r=await handler(request('/v1/auth/me',{headers:{cookie}}),{DB:db});assert.equal(r.status,200);assert.equal((await r.json()).organizations[0].id,'org');
 r=await handler(request('/v1/auth/logout',{method:'POST',headers:{origin,cookie}}),{DB:db});assert.equal(r.status,200);
 r=await handler(request('/v1/auth/me',{headers:{cookie}}),{DB:db});assert.equal(r.status,401);
});

test('Worker não libera API sem configuração e não aceita token em cabeçalho arbitrário',async()=>{
 const worker=(await import('../src/worker.mjs')).default;
 let r=await worker.fetch(req(),{});assert.equal(r.status,503);
 const {db}=dbFixture();r=await worker.fetch(new Request('https://app.example.test/v1/auth/me',{headers:{'x-user-id':'u'}}),{DB:db,GOOGLE_CLIENT_ID:'client',APP_ORIGIN:'https://app.example.test'});assert.equal(r.status,401);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createConnection} from '../src/connections.mjs';
import {createDestinationHandler} from '../src/destination-http.mjs';

const secret=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
const origin='https://app.example.test',base='/v1/organizations/a/destinations';
function fixture(){
 const raw=new DatabaseSync(':memory:');
 raw.exec(readFileSync(new URL('../recovered/schema-snapshot.sql',import.meta.url),'utf8'));
 raw.exec(readFileSync(new URL('../migrations/0005_destination_connections.sql',import.meta.url),'utf8'));
 raw.exec("INSERT INTO organizations(id,name) VALUES('a','A'); INSERT INTO users(id,email,password_hash) VALUES('owner','o@example.test','x'),('viewer','v@example.test','x'); INSERT INTO memberships VALUES('owner','a','owner'),('viewer','a','viewer');");
 const DB={
  prepare(q){return {
   bind(...args){this.args=args;return this},
   async first(){return raw.prepare(q).get(...(this.args||[]))||null},
   async all(){return {results:raw.prepare(q).all(...(this.args||[]))}},
   async run(){return {meta:{changes:Number(raw.prepare(q).run(...(this.args||[])).changes)}}}
  }},
  async batch(xs){raw.exec('BEGIN');try{const out=[];for(const x of xs)out.push(await x.run());raw.exec('COMMIT');return out}catch(error){raw.exec('ROLLBACK');throw error}}
 };
 return {raw,DB};
}
const req=(path,method='GET',body,headers={})=>new Request(origin+path,{method,headers:{...(method==='GET'?{}:{origin,'content-type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
const env={CREDENTIAL_ACTIVE_KEY_ID:'test-key',CREDENTIAL_ACTIVE_KEY:secret};

test('owner verifies Telegram destination using encrypted connection and lists metadata only',async()=>{
 const {raw,DB}=fixture(),connection=await createConnection(DB,{userId:'owner'},'a',{provider:'telegram',credential:'bot-token-secret'},{keyId:env.CREDENTIAL_ACTIVE_KEY_ID,secret:env.CREDENTIAL_ACTIVE_KEY});
 let user='owner',observedToken;const handler=createDestinationHandler({allowedOrigin:origin,authenticate:async()=>({userId:user}),telegram:{async verifyDestination({token,chatId}){observedToken=token;return {chatId,title:'Deals',type:'channel'}}}});
 const response=await handler(req(`${base}/verify`,'POST',{connectionId:connection.id,chatId:'-1001234567890'}),{...env,DB});
 assert.equal(response.status,201);const {item}=await response.json();assert.equal(item.channel,'telegram');assert.equal(item.verified_at!==null,true);assert.equal(item.enabled,1);assert.equal(item.connection_id,connection.id);assert.equal(observedToken,'bot-token-secret');
 const listed=await handler(req(base),{...env,DB});assert.equal(listed.status,200);assert.equal(JSON.stringify(await listed.json()).includes('bot-token-secret'),false);assert.equal(raw.prepare("SELECT status FROM connections WHERE id=?").get(connection.id).status,'verified');
});

test('does not persist a destination when Telegram verification fails',async()=>{
 const {raw,DB}=fixture(),connection=await createConnection(DB,{userId:'owner'},'a',{provider:'telegram',credential:'bot-token-secret'},{keyId:env.CREDENTIAL_ACTIVE_KEY_ID,secret:env.CREDENTIAL_ACTIVE_KEY});
 const handler=createDestinationHandler({allowedOrigin:origin,authenticate:async()=>({userId:'owner'}),telegram:{async verifyDestination(){const error=new Error();error.code='DESTINATION_PERMISSION_REQUIRED';throw error}}});
 const response=await handler(req(`${base}/verify`,'POST',{connectionId:connection.id,chatId:'-1001234567890'}),{...env,DB});
 assert.equal(response.status,422);assert.equal(raw.prepare('SELECT COUNT(*) n FROM destinations').get().n,0);assert.equal(raw.prepare('SELECT status FROM connections WHERE id=?').get(connection.id).status,'not_verified');
});

test('only owner can configure destinations and owner can disable verified destination',async()=>{
 const {raw,DB}=fixture(),connection=await createConnection(DB,{userId:'owner'},'a',{provider:'telegram',credential:'bot-token-secret'},{keyId:env.CREDENTIAL_ACTIVE_KEY_ID,secret:env.CREDENTIAL_ACTIVE_KEY});
 let user='viewer';const handler=createDestinationHandler({allowedOrigin:origin,authenticate:async()=>({userId:user}),telegram:{async verifyDestination({chatId}){return {chatId,title:'Deals',type:'channel'}}}});
 assert.equal((await handler(req(base),{...env,DB})).status,403);assert.equal((await handler(req(`${base}/verify`,'POST',{connectionId:connection.id,chatId:'-1001234567890'}),{...env,DB})).status,403);
 user='owner';const created=await handler(req(`${base}/verify`,'POST',{connectionId:connection.id,chatId:'-1001234567890'}),{...env,DB});const destination=(await created.json()).item;
 const disabled=await handler(req(`${base}/${destination.id}`,'DELETE'),{...env,DB});assert.equal(disabled.status,200);assert.equal((await disabled.json()).item.enabled,false);assert.equal(raw.prepare('SELECT enabled,verified_at FROM destinations WHERE id=?').get(destination.id).enabled,0);assert.equal(raw.prepare('SELECT verified_at FROM destinations WHERE id=?').get(destination.id).verified_at,null);
});

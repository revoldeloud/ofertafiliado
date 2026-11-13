import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createSearchRuleHandler} from '../src/search-rule-http.mjs';
function fixture(){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../recovered/schema-snapshot.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('../migrations/0003_search_rules.sql',import.meta.url),'utf8'));
 sql.exec("INSERT INTO organizations(id,name) VALUES('a','A'),('b','B'); INSERT INTO users(id,email,password_hash) VALUES('u','u@example.test','x'),('v','v@example.test','x'),('r','r@example.test','x'); INSERT INTO memberships VALUES('u','a','owner'),('v','b','owner'),('r','a','viewer');");
 const DB={
  prepare(q){return {bind(...args){this.args=args;return this},async first(){return sql.prepare(q).get(...(this.args||[]))||null},async all(){return {results:sql.prepare(q).all(...(this.args||[]))}},async run(){return {meta:{changes:Number(sql.prepare(q).run(...(this.args||[])).changes)}}}}},
  async batch(items){sql.exec('BEGIN');try{const results=[];for(const item of items)results.push(await item.run());sql.exec('COMMIT');return results}catch(error){sql.exec('ROLLBACK');throw error}}
 };return {DB,sql};
}
const origin='https://app.example.test',base='/v1/organizations/a/search-rules';
const rule={marketplace:'shopee',niche:'Casa e cozinha',keywords:['cafeteira','cozinha'],minPrice:20,maxPrice:300};
const req=(path,method='GET',body,headers={})=>new Request(origin+path,{method,headers:{...(method==='GET'?{}:{origin,'content-type':'application/json'}),...headers},...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)})});
test('CRUD isola tenant, restringe papel e audita alterações',async()=>{
 const env=fixture();let user='u';const h=createSearchRuleHandler({allowedOrigin:origin,authenticate:async()=>({userId:user})});
 let r=await h(req(base,'POST',rule),env);assert.equal(r.status,201);const created=(await r.json()).item;assert.deepEqual(created.keywords,rule.keywords);assert.equal(created.enabled,true);
 r=await h(req(base),env);assert.equal((await r.json()).items.length,1);
 user='r';r=await h(req(base,'POST',rule),env);assert.equal(r.status,403);
 user='v';r=await h(req('/v1/organizations/b/search-rules'),env);assert.deepEqual((await r.json()).items,[]);
 user='u';r=await h(req(base+'/'+created.id,'PUT',{...rule,enabled:false}),env);assert.equal((await r.json()).item.enabled,false);
 r=await h(req(base+'/'+created.id,'DELETE'),env);assert.deepEqual((await r.json()).item,{id:created.id,deleted:true});
 assert.equal(env.sql.prepare("SELECT COUNT(*) n FROM audit_events WHERE resource_type='search_rule'").get().n,3);
});
test('rejeita regra inválida, origem incorreta e cliente não autenticado',async()=>{
 const env=fixture(),h=createSearchRuleHandler({allowedOrigin:origin,authenticate:async()=>({userId:'u'})});
 assert.equal((await h(req(base,'POST',{...rule,minPrice:900,maxPrice:10}),env)).status,400);
 assert.equal((await h(req(base,'POST',rule,{origin:'https://evil.test'}),env)).status,403);
 const noAuth=createSearchRuleHandler({allowedOrigin:origin,authenticate:async()=>null});assert.equal((await noAuth(req(base),env)).status,401);
});

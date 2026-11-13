import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createPublicationHandler} from '../src/publication-http.mjs';
function fixture(){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../recovered/schema-snapshot.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('../migrations/0004_publication_approval.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('../migrations/0005_destination_connections.sql',import.meta.url),'utf8'));
 sql.exec("INSERT INTO organizations(id,name) VALUES('a','A'),('b','B'); INSERT INTO users(id,email,password_hash) VALUES('u','u@example.test','x'),('v','v@example.test','x'),('r','r@example.test','x'); INSERT INTO memberships VALUES('u','a','owner'),('v','b','owner'),('r','a','viewer'); INSERT INTO campaigns(id,organization_id,name,marketplace,niche,keywords) VALUES('c','a','Casa','shopee','casa','cafe'); INSERT INTO connections(id,organization_id,provider,status,encrypted_credentials) VALUES('conn','a','telegram','verified','test-only'); INSERT INTO destinations(id,organization_id,channel,external_id,verified_at,enabled,connection_id) VALUES('d','a','telegram','-1001','2026-11-13T12:00:00Z',1,'conn'); INSERT INTO offers(id,organization_id,marketplace,external_id,title,price_amount,currency,product_url,affiliate_url,affiliate_link_status,fetched_at) VALUES('o','a','shopee','p1','Cafeteira',25,'BRL','https://shopee.com.br/p1','https://shopee.com.br/a','verified','2026-11-13T12:00:00Z');");
 const DB={
  prepare(q){return {bind(...args){this.args=args;return this},async first(){return sql.prepare(q).get(...(this.args||[]))||null},async all(){return {results:sql.prepare(q).all(...(this.args||[]))}},async run(){return {meta:{changes:Number(sql.prepare(q).run(...(this.args||[])).changes)}}}}},
  async batch(items){sql.exec('BEGIN');try{const results=[];for(const item of items)results.push(await item.run());sql.exec('COMMIT');return results}catch(e){sql.exec('ROLLBACK');throw e}}
 };return {DB,sql};
}
const origin='https://app.example.test',base='/v1/organizations/a/publications',body={campaignId:'c',destinationId:'d',offerId:'o'};
const req=(path,method='GET',data,headers={})=>new Request(origin+path,{method,headers:{...(method==='GET'?{}:{origin,'content-type':'application/json'}),...headers},...(data===undefined?{}:{body:typeof data==='string'?data:JSON.stringify(data)})});
test('cria prévia pendente, aprova, cancela e registra histórico sem enviar',async()=>{
 const env=fixture();let user='u';const h=createPublicationHandler({allowedOrigin:origin,authenticate:async()=>({userId:user})});
 let r=await h(req(base,'POST',body),env);assert.equal(r.status,201);const job=(await r.json()).item;assert.equal(job.status,'pending_approval');assert.match(job.message_snapshot,/Cafeteira/);assert.match(job.message_snapshot,/BRL 25.00/);
 r=await h(req(base),env);assert.equal((await r.json()).items.length,1);
 r=await h(req(`${base}/${job.id}/approve`,'POST'),env);assert.equal((await r.json()).item.status,'approved');
 r=await h(req(`${base}/${job.id}/approve`,'POST'),env);assert.equal(r.status,409);
 r=await h(req(`${base}/${job.id}/cancel`,'POST'),env);assert.equal((await r.json()).item.status,'cancelled');
 assert.equal(env.sql.prepare('SELECT COUNT(*) n FROM publication_attempts').get().n,0);
 assert.equal(env.sql.prepare("SELECT COUNT(*) n FROM audit_events WHERE resource_type='publication_job'").get().n,3);
});
test('impede duplicata e exige oferta, destino e campanha aptos',async()=>{
 const env=fixture(),h=createPublicationHandler({allowedOrigin:origin,authenticate:async()=>({userId:'u'})});
 const first=await h(req(base,'POST',body),env),job=(await first.json()).item;
 const dupe=await h(req(base,'POST',body),env);assert.equal((await dupe.json()).item.reused,true);
 env.sql.prepare("INSERT INTO offers(id,organization_id,marketplace,external_id,title,affiliate_url,affiliate_link_status,fetched_at) VALUES('o2','a','shopee','p2','Outro item','https://shopee.com.br/x','unverified','2026-11-13T12:00:00Z')").run();
 assert.equal((await h(req(base,'POST',{...body,offerId:'o2'}),env)).status,409);
 env.sql.prepare("INSERT INTO offers(id,organization_id,marketplace,external_id,title,affiliate_url,affiliate_link_status,fetched_at) VALUES('o3','a','shopee','p3','Outro item','https://shopee.com.br/y','verified','2026-11-13T12:00:00Z')").run();
 env.sql.prepare("UPDATE campaigns SET status='paused' WHERE id='c'").run();
 assert.equal((await h(req(base,'POST',{...body,offerId:'o3'}),env)).status,409);
 assert.equal((await h(req(`${base}/${job.id}/approve`,'POST'),env)).status,200);
});
test('bloqueia criar ou aprovar quando a conexão que verificou o destino foi desconectada',async()=>{
 const env=fixture(),h=createPublicationHandler({allowedOrigin:origin,authenticate:async()=>({userId:'u'})});
 const created=await h(req(base,'POST',body),env),job=(await created.json()).item;
 env.sql.prepare("INSERT INTO offers(id,organization_id,marketplace,external_id,title,affiliate_url,affiliate_link_status,fetched_at) VALUES('o2','a','shopee','p2','Outro item','https://shopee.com.br/x','verified','2026-11-13T12:00:00Z')").run();
 env.sql.prepare("UPDATE connections SET status='disconnected' WHERE id='conn'").run();
 assert.equal((await h(req(base,'POST',{...body,offerId:'o2'}),env)).status,404);
 assert.equal((await h(req(`${base}/${job.id}/approve`,'POST'),env)).status,409);
});
test('bloqueia viewer, outra organização e origem não permitida',async()=>{
 const env=fixture();let user='r';const h=createPublicationHandler({allowedOrigin:origin,authenticate:async()=>({userId:user})});
 assert.equal((await h(req(base,'POST',body),env)).status,403);
 user='v';assert.equal((await h(req(base,'POST',body),env)).status,404);
 user='u';assert.equal((await h(req(base,'POST',body,{origin:'https://evil.test'}),env)).status,403);
});

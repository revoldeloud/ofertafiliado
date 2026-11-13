import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { createCampaign,listCampaigns,updateCampaign,pauseCampaign,resumeCampaign } from '../src/campaigns.mjs';
let raw, db;
class Statement {
 constructor(sql) { this.sql=sql; this.params=[]; }
 bind(...params) { this.params=params; return this; }
 async first() { return raw.prepare(this.sql).get(...this.params) || null; }
 async all() { return {results:raw.prepare(this.sql).all(...this.params)}; }
 async run() { let r=raw.prepare(this.sql).run(...this.params); return {meta:{changes:Number(r.changes)}}; }
}
beforeEach(() => {
 raw=new DatabaseSync(':memory:');raw.exec(fs.readFileSync(new URL('../recovered/schema-snapshot.sql',import.meta.url),'utf8'));
 raw.exec("INSERT INTO organizations(id,name) VALUES('a','A'),('b','B'); INSERT INTO users(id,email,password_hash) VALUES('alice','a@example.test','x'),('bob','b@example.test','x'),('viewer','v@example.test','x'); INSERT INTO memberships VALUES('alice','a','owner'),('bob','b','owner'),('viewer','a','viewer');");
 db={prepare:s=>new Statement(s),batch:async xs=>{raw.exec('BEGIN');try{let r=[];for(const x of xs)r.push(await x.run());raw.exec('COMMIT');return r}catch(e){raw.exec('ROLLBACK');throw e}}};
});
const input={name:'Casa',niche:'cozinha',marketplace:'shopee',keywords:'panela'};
const alice={userId:'alice'},bob={userId:'bob'},viewer={userId:'viewer'};
const reject=(p,code)=>assert.rejects(p,e=>e.code===code);
test('cria rascunho e registra auditoria sem dados falsos',async()=>{const c=await createCampaign(db,alice,'a',input);assert.equal(c.status,'draft');assert.equal((await listCampaigns(db,alice,'a')).length,1);assert.equal(raw.prepare('SELECT count(*) n FROM audit_events').get().n,1)});
test('isola organizações mesmo com ID de campanha conhecido',async()=>{const c=await createCampaign(db,alice,'a',input);assert.deepEqual(await listCampaigns(db,bob,'b'),[]);await reject(listCampaigns(db,bob,'a'),'NOT_FOUND');await reject(updateCampaign(db,bob,'b',c.id,input),'NOT_FOUND');await reject(pauseCampaign(db,bob,'b',c.id),'NOT_FOUND');assert.equal(raw.prepare('SELECT count(*) n FROM audit_events').get().n,1)});
test('exige identidade e restringe gravação por papel',async()=>{await reject(listCampaigns(db,null,'a'),'UNAUTHORIZED');await reject(createCampaign(db,viewer,'a',input),'FORBIDDEN');assert.deepEqual(await listCampaigns(db,viewer,'a'),[])});
test('valida entrada, edita e pausa com auditoria',async()=>{await reject(createCampaign(db,alice,'a',{...input,name:' '}),'INVALID_CAMPAIGN');await reject(createCampaign(db,alice,'a',{...input,marketplace:'fake'}),'INVALID_CAMPAIGN');const c=await createCampaign(db,alice,'a',input);const updated=await updateCampaign(db,alice,'a',c.id,{...input,name:'Casa nova'});assert.equal(updated.name,'Casa nova');assert.equal((await pauseCampaign(db,alice,'a',c.id)).status,'paused');await pauseCampaign(db,alice,'a',c.id);assert.equal(raw.prepare('SELECT count(*) n FROM audit_events').get().n,3)});
test('falha na auditoria reverte a criação',async()=>{raw.exec('DROP TABLE audit_events');await assert.rejects(createCampaign(db,alice,'a',input));assert.equal(raw.prepare('SELECT count(*) n FROM campaigns').get().n,0)});

test('retoma somente como rascunho, sem iniciar publicações',async()=>{const c=await createCampaign(db,alice,'a',input);await pauseCampaign(db,alice,'a',c.id);await reject(resumeCampaign(db,bob,'b',c.id),'NOT_FOUND');assert.equal((await resumeCampaign(db,alice,'a',c.id)).status,'draft');assert.equal(raw.prepare('SELECT count(*) n FROM audit_events').get().n,3)});
test('revogação entre checagem e gravação impede criação e auditoria',async()=>{const batch=db.batch;db.batch=async statements=>{raw.exec("UPDATE memberships SET role='viewer' WHERE user_id='alice' AND organization_id='a'");return batch(statements)};await reject(createCampaign(db,alice,'a',input),'FORBIDDEN');assert.equal(raw.prepare('SELECT count(*) n FROM campaigns').get().n,0);assert.equal(raw.prepare('SELECT count(*) n FROM audit_events').get().n,0)});

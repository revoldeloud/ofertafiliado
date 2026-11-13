import {DomainError} from './campaigns.mjs';
const fail=(code,status)=>{throw new DomainError(code,status)};
const safe=/^[A-Za-z0-9_-]{1,128}$/;
const fields='id,organization_id,marketplace,niche,keywords_json,min_price,max_price,enabled,created_at,updated_at';
const writeAccess="EXISTS (SELECT 1 FROM memberships WHERE user_id=? AND organization_id=? AND role IN ('owner','operator'))";

function validate(input){
 if(!input||typeof input!=='object'||Array.isArray(input))fail('INVALID_RULE',400);
 const niche=typeof input.niche==='string'?input.niche.trim():'';
 if(niche.length<2||niche.length>100||!['shopee','mercado_livre'].includes(input.marketplace))fail('INVALID_RULE',400);
 if(!Array.isArray(input.keywords)||input.keywords.length<1||input.keywords.length>30)fail('INVALID_RULE',400);
 const keywords=input.keywords.map(k=>typeof k==='string'?k.trim():'');
 if(keywords.some(k=>k.length<1||k.length>80)||new Set(keywords.map(k=>k.toLocaleLowerCase('pt-BR'))).size!==keywords.length)fail('INVALID_RULE',400);
 const min=input.minPrice??null,max=input.maxPrice??null;
 if((min!==null&&(!Number.isFinite(min)||min<0))||(max!==null&&(!Number.isFinite(max)||max<0))||(min!==null&&max!==null&&min>max))fail('INVALID_RULE',400);
 if(input.enabled!==undefined&&typeof input.enabled!=='boolean')fail('INVALID_RULE',400);
 return {marketplace:input.marketplace,niche,keywords,min,max,enabled:input.enabled===false?0:1};
}
async function requireMember(db,identity,org,write=false){
 if(!identity||typeof identity.userId!=='string'||!identity.userId)fail('UNAUTHORIZED',401);
 if(typeof org!=='string'||!safe.test(org))fail('NOT_FOUND',404);
 const member=await db.prepare('SELECT role FROM memberships WHERE user_id=? AND organization_id=?').bind(identity.userId,org).first();
 if(!member)fail('NOT_FOUND',404);if(write&&!['owner','operator'].includes(member.role))fail('FORBIDDEN',403);
}
export async function listSearchRules(db,identity,org){
 await requireMember(db,identity,org);
 const result=await db.prepare(`SELECT ${fields} FROM search_rules WHERE organization_id=? AND EXISTS (SELECT 1 FROM memberships WHERE user_id=? AND organization_id=?) ORDER BY created_at DESC,id`).bind(org,identity.userId,org).all();
 return result.results.map(row=>({...row,keywords:JSON.parse(row.keywords_json),enabled:row.enabled===1}));
}
export async function createSearchRule(db,identity,org,input){
 await requireMember(db,identity,org,true);const data=validate(input),id=crypto.randomUUID();
 const result=await db.batch([
  db.prepare(`INSERT INTO search_rules(id,organization_id,marketplace,niche,keywords_json,min_price,max_price,enabled) SELECT ?,?,?,?,?,?,?,? WHERE ${writeAccess}`).bind(id,org,data.marketplace,data.niche,JSON.stringify(data.keywords),data.min,data.max,data.enabled,identity.userId,org),
  db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'search_rule.created','search_rule',? WHERE changes()>0").bind(crypto.randomUUID(),org,identity.userId,id)
 ]);
 if(!result[0].meta.changes)fail('FORBIDDEN',403);
 const item=await db.prepare(`SELECT ${fields} FROM search_rules WHERE id=? AND organization_id=?`).bind(id,org).first();
 return {...item,keywords:JSON.parse(item.keywords_json),enabled:item.enabled===1};
}
export async function updateSearchRule(db,identity,org,id,input){
 await requireMember(db,identity,org,true);if(typeof id!=='string'||!safe.test(id))fail('NOT_FOUND',404);const data=validate(input);
 const result=await db.batch([
  db.prepare(`UPDATE search_rules SET marketplace=?,niche=?,keywords_json=?,min_price=?,max_price=?,enabled=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND organization_id=? AND ${writeAccess}`).bind(data.marketplace,data.niche,JSON.stringify(data.keywords),data.min,data.max,data.enabled,id,org,identity.userId,org),
  db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?, 'search_rule.updated','search_rule',id FROM search_rules WHERE id=? AND organization_id=? AND changes()>0").bind(crypto.randomUUID(),org,identity.userId,id,org)
 ]);
 if(!result[0].meta.changes)fail('NOT_FOUND',404);
 const item=await db.prepare(`SELECT ${fields} FROM search_rules WHERE id=? AND organization_id=?`).bind(id,org).first();
 return {...item,keywords:JSON.parse(item.keywords_json),enabled:item.enabled===1};
}
export async function deleteSearchRule(db,identity,org,id){
 await requireMember(db,identity,org,true);if(typeof id!=='string'||!safe.test(id))fail('NOT_FOUND',404);
 const result=await db.batch([
  db.prepare(`DELETE FROM search_rules WHERE id=? AND organization_id=? AND ${writeAccess}`).bind(id,org,identity.userId,org),
  db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'search_rule.deleted','search_rule',? WHERE changes()>0").bind(crypto.randomUUID(),org,identity.userId,id)
 ]);
 if(!result[0].meta.changes)fail('NOT_FOUND',404);return {id,deleted:true};
}

import { requireRole, WRITER } from './guards.mjs';
import { fail } from './errors.mjs';
import { auditIfChanged } from './audit.mjs';
export const DEFAULT_TEMPLATE = '🔥 OFERTA IMPERDÍVEL\n\n📦 {nome}\n\nDe: {preco_anterior}\n🔥 Por: {preco_atual}\n\n🏷️ Desconto: {desconto}\n🎟️ Cupom: {cupom}\n\n🔗 Link do produto: {link}';
export const TOKENS = ['nome','preco_atual','preco_anterior','desconto','cupom','link'];
export async function getTemplate(db,identity,org) {
 await requireRole(db,identity,org);
 const row=await db.prepare('SELECT body,updated_at FROM message_templates WHERE organization_id=?').bind(org).first();
 return {...(row || {body:DEFAULT_TEMPLATE,updated_at:null}),tokens:TOKENS,custom:!!row};
}
export async function saveTemplate(db,identity,org,input) {
 await requireRole(db,identity,org,'write');
 const body=input?.body;
 if(typeof body!=='string' || body.length<20 || body.length>650 || /[\x00-\x08\x0b-\x1f]/.test(body) || ['nome','preco_atual','link'].some(t=>!body.includes('{'+t+'}')) || [...body.matchAll(/\{([^}]+)\}/g)].some(m=>!TOKENS.includes(m[1]))) fail('INVALID_TEMPLATE',400);
 const result=await db.batch([db.prepare(`INSERT INTO message_templates(organization_id,body) SELECT ?,? WHERE ${WRITER} ON CONFLICT(organization_id) DO UPDATE SET body=excluded.body,updated_at=CURRENT_TIMESTAMP`).bind(org,body,identity.userId,org),auditIfChanged(db,org,identity.userId,'template.saved','message_template',org)]);
 if(!result[0].meta.changes) fail('FORBIDDEN',403);
 return getTemplate(db,identity,org);
}

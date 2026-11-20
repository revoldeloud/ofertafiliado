import { requireRole, OWNER } from './guards.mjs';
import { fail } from './errors.mjs';
import { isAllowedUrl } from './urls.mjs';
import { auditIfChanged } from './audit.mjs';
export async function setAffiliateLink(db,identity,org,id,input) {
  await requireRole(db,identity,org,'owner');
  if (input?.authorized !== true || !isAllowedUrl(input.url,'ml_link')) fail('LINK_NOT_VERIFIED',422);
  const result = await db.batch([
    db.prepare(`UPDATE offers SET affiliate_url=?,affiliate_link_status='user_authorized' WHERE id=? AND organization_id=? AND marketplace='mercado_livre' AND ${OWNER}`).bind(input.url,id,org,identity.userId,org),
    auditIfChanged(db,org,identity.userId,'offer.link_authorized','offer',id),
  ]);
  if (!result[0].meta.changes) fail('NOT_FOUND',404);
  return { saved:true,status:'user_authorized' };
}

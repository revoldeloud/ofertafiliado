/** Auditoria atômica: deve vir imediatamente após o comando de gravação no mesmo db.batch([...]). */
export const auditIfChanged = (db, org, actorId, action, resourceType, resourceId) =>
  db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,?,?,? WHERE changes()>0")
    .bind(crypto.randomUUID(), org, actorId ?? null, action, resourceType, String(resourceId));
export const auditNow = (db, org, actorId, action, resourceType, resourceId) =>
  db.prepare("INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id) VALUES(?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), org, actorId ?? null, action, resourceType, String(resourceId));

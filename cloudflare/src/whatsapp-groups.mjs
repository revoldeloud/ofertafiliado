/** Normalize the protocol bridge's light group overview for the panel. */
export function normalizeWhatsAppGroups(overviews) {
  return Object.values(overviews || {}).flatMap(group => {
    const id = typeof group?.id === 'string' ? group.id : '';
    if (!/^\d{5,30}(?:-\d{5,20})?@g\.us$/.test(id)) return [];
    const subject = typeof group.subject === 'string' ? group.subject.trim() : '';
    return [{ id, title: (subject || 'Grupo sem nome').slice(0, 300) }];
  }).slice(0, 500);
}

import { fail } from './errors.mjs';

export async function whatsappSession(env, org, path, method = 'GET', body) {
  if (!env.WHATSAPP_SESSIONS || typeof org !== 'string' || !org) fail('WHATSAPP_NOT_CONFIGURED', 424);
  const id = env.WHATSAPP_SESSIONS.idFromName(org);
  const response = await env.WHATSAPP_SESSIONS.get(id).fetch(`https://whatsapp-session${path}`, {
    method,
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  });
  let data;
  try { data = await response.json(); } catch { fail('WHATSAPP_PROVIDER_FAILURE', 502); }
  if (!response.ok) fail(typeof data?.error === 'string' ? data.error : 'WHATSAPP_PROVIDER_FAILURE', response.status);
  return data;
}

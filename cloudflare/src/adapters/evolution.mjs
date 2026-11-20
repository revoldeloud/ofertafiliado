import { DomainError, fail } from '../errors.mjs';

// Evolution is an external persistent service; never forward API keys to arbitrary origins.
export function evolutionOrigin(env, value) {
  let u;
  try { u = new URL(value); } catch { fail('INVALID_EVOLUTION_URL', 400); }
  if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/i.test(u.hostname) || /(?:^|\.)(?:localhost|local|internal|test|invalid)$/.test(u.hostname) && !u.hostname.endsWith('.example.test')) fail('EVOLUTION_ORIGIN_NOT_ALLOWED',422);
  const allowed = String(env.EVOLUTION_ALLOWED_ORIGINS || '').split(',').map(s => s.trim());
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.pathname !== '/' || u.search || u.hash || !allowed.includes(u.origin)) fail('EVOLUTION_ORIGIN_NOT_ALLOWED', 422);
  return u.origin;
}
export class EvolutionError extends DomainError {
  constructor(code, retryable = false, definite = true, retryAfter = null) {
    super(code, code === 'RATE_LIMITED' ? 429 : 502);
    this.info = { code, retryable, definite, retryAfter };
  }
}
async function call(env, deps, creds, method, path, body, sending = false) {
  const origin = evolutionOrigin(env, creds.base_url);
  let res;
  try { res = await deps.fetch(origin + path + '/' + encodeURIComponent(creds.instance), {
    method, redirect: 'manual', signal: AbortSignal.timeout(20000),
    headers: { apikey: creds.api_key, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }); } catch { throw new EvolutionError(sending ? 'UNKNOWN_DELIVERY' : 'PROVIDER_FAILURE', false, !sending); }
  if (res.status === 403 && sending) throw new EvolutionError('DESTINATION_REJECTED');
  if (res.status === 401 || res.status === 403) throw new EvolutionError('UNAUTHORIZED');
  if (res.status === 429) {
    const n = Number(res.headers.get('retry-after'));
    throw new EvolutionError('RATE_LIMITED', true, true, Number.isFinite(n) && n > 0 ? Math.min(n, 3600) : 60);
  }
  if (!res.ok) throw new EvolutionError(sending && res.status >= 500 ? 'UNKNOWN_DELIVERY' : 'PROVIDER_FAILURE', false, !(sending && res.status >= 500));
  try { return await res.json(); } catch { throw new EvolutionError(sending ? 'UNKNOWN_DELIVERY' : 'PROVIDER_FAILURE', false, !sending); }
}
export async function evolutionState(env, deps, creds) {
  const data = await call(env, deps, creds, 'GET', '/instance/connectionState');
  const state = data?.instance?.state ?? data?.state;
  if (!['open','close','connecting'].includes(state)) fail('PROVIDER_FAILURE', 502);
  return { state };
}
export async function evolutionQr(env, deps, creds) {
  const data = await call(env, deps, creds, 'GET', '/instance/connect');
  const raw = data?.base64 ?? data?.qrcode?.base64;
  if (typeof raw !== 'string' || raw.length > 200000 || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(raw)) {
    const state = await evolutionState(env, deps, creds);
    if (state.state === 'open') return { state: 'open', qr: null };
    fail('QR_NOT_AVAILABLE', 409);
  }
  return { state: 'connecting', qr: raw };
}
export async function evolutionGroups(env, deps, creds) {
  // Query must precede path instance; this endpoint accepts getParticipants as query.
  const origin = evolutionOrigin(env, creds.base_url);
  let res;
  try { res = await deps.fetch(`${origin}/group/fetchAllGroups/${encodeURIComponent(creds.instance)}?getParticipants=false`, {
    headers: { apikey: creds.api_key }, redirect: 'manual', signal: AbortSignal.timeout(20000),
  }); } catch { fail('PROVIDER_FAILURE', 502); }
  if (res.status === 401 || res.status === 403) fail('PROVIDER_UNAUTHORIZED', 424);
  if (res.status === 429) fail('RATE_LIMITED', 429);
  if (!res.ok) fail('PROVIDER_FAILURE', 502);
  let data; try { data = await res.json(); } catch { fail('PROVIDER_FAILURE', 502); }
  if (!Array.isArray(data)) fail('PROVIDER_FAILURE', 502);
  return data.slice(0, 500).filter(g => typeof g.id === 'string' && /^\d{5,30}(?:-\d{5,20})?@g\.us$/.test(g.id))
    .map(g => ({ id: g.id, title: String(g.subject || g.id).replace(/[\x00-\x1f]/g,' ').slice(0,150) }));
}
export async function verifyEvolutionGroup(env, deps, creds, id) {
  if ((await evolutionState(env, deps, creds)).state !== 'open') fail('EVOLUTION_DISCONNECTED', 424);
  const group = (await evolutionGroups(env, deps, creds)).find(g => g.id === id);
  if (!group) fail('DESTINATION_REJECTED', 422);
  return { chatId: group.id, title: group.title };
}
export async function sendEvolution(env, deps, creds, number, text, image = null) {
  if (!/^\d{5,30}(?:-\d{5,20})?@g\.us$/.test(number)) fail('INVALID_DESTINATION', 400);
  const data = await call(env, deps, creds, 'POST', image ? '/message/sendMedia' : '/message/sendText', image ? {
    number, mediatype: 'image', media: image, caption: text, mimetype: 'image/jpeg', fileName: 'oferta.jpg',
  } : { number, text, linkPreview: true }, true);
  const id = data?.key?.id ?? data?.messageId;
  if (typeof id !== 'string' || !id || id.length > 200) throw new EvolutionError('UNKNOWN_DELIVERY', false, false);
  // Confirms acceptance by the provider, never claims recipient read/delivery.
  return { message_id: id };
}

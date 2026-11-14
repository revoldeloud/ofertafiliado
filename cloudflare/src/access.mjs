import { fail } from './errors.mjs';
/** Verificação do JWT do Cloudflare Access (RS256) — única fonte de identidade em produção. */
const keyCache = new Map(); // team -> { keys: Map(kid -> JWK), fetchedAt }
const TTL = 10 * 60_000, MIN_REFETCH = 60_000, SKEW = 60;
export const resetAccessCache = () => keyCache.clear();

const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
const parseJson = (s) => { try { return JSON.parse(new TextDecoder().decode(b64u(s))); } catch { return null; } };

export function normalizeTeamDomain(value) {
  let u;
  try { u = new URL(value); } catch { return null; }
  if (u.protocol !== 'https:' || !u.hostname.endsWith('.cloudflareaccess.com') || u.port || u.username) return null;
  return u.origin;
}
async function loadKeys(team, fetchFn, nowMs, force) {
  const cached = keyCache.get(team);
  if (cached && !force && nowMs - cached.fetchedAt < TTL) return cached.keys;
  if (cached && force && nowMs - cached.fetchedAt < MIN_REFETCH) return cached.keys;
  let body;
  try {
    const res = await fetchFn(`${team}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error('status');
    body = await res.json();
  } catch { if (cached) return cached.keys; fail('AUTH_UNAVAILABLE', 503); }
  const keys = new Map((body.keys || []).filter((k) => k.kty === 'RSA' && k.kid && k.n && k.e).map((k) => [k.kid, k]));
  keyCache.set(team, { keys, fetchedAt: nowMs });
  return keys;
}
/** cfg: { teamDomain, aud, fetchFn, nowMs } → { email } ou lança UNAUTHORIZED (401). */
export async function verifyAccessJwt(token, cfg) {
  const team = normalizeTeamDomain(cfg.teamDomain || '');
  if (!team || !cfg.aud) fail('AUTH_NOT_CONFIGURED', 503);
  const parts = typeof token === 'string' ? token.split('.') : [];
  if (parts.length !== 3) fail('UNAUTHORIZED', 401);
  const header = parseJson(parts[0]), payload = parseJson(parts[1]);
  if (!header || !payload || header.alg !== 'RS256' || typeof header.kid !== 'string') fail('UNAUTHORIZED', 401);
  let keys = await loadKeys(team, cfg.fetchFn, cfg.nowMs, false);
  if (!keys.has(header.kid)) keys = await loadKeys(team, cfg.fetchFn, cfg.nowMs, true);
  const jwk = keys.get(header.kid);
  if (!jwk) fail('UNAUTHORIZED', 401);
  let valid = false;
  try {
    const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  } catch { valid = false; }
  if (!valid) fail('UNAUTHORIZED', 401);
  const now = Math.floor(cfg.nowMs / 1000);
  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (payload.iss !== team || !auds.includes(cfg.aud)) fail('UNAUTHORIZED', 401);
  if (typeof payload.exp !== 'number' || payload.exp + SKEW < now) fail('UNAUTHORIZED', 401);
  if (payload.nbf !== undefined && (typeof payload.nbf !== 'number' || payload.nbf - SKEW > now)) fail('UNAUTHORIZED', 401);
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) fail('UNAUTHORIZED', 401);
  return { email };
}
/** Obtém o e-mail verificado da requisição. Bypass de desenvolvimento: somente ENVIRONMENT=development + localhost. */
export async function emailFromRequest(request, env, deps) {
  const url = new URL(request.url);
  if (env.ENVIRONMENT === 'development' && env.DEV_AUTH_EMAIL && ['localhost', '127.0.0.1'].includes(url.hostname)) {
    return String(env.DEV_AUTH_EMAIL).trim().toLowerCase();
  }
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token) fail('UNAUTHORIZED', 401);
  const { email } = await verifyAccessJwt(token, { teamDomain: env.ACCESS_TEAM_DOMAIN, aud: env.ACCESS_AUD, fetchFn: deps.fetch, nowMs: deps.now().getTime() });
  return email;
}

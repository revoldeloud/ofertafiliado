import { DomainError, fail } from './errors.mjs';
const HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};
export const respond = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });
export function errorResponse(e, path = '') {
  if (e instanceof DomainError) return respond({ code: e.code, ...(e.extra ? { details: e.extra } : {}) }, e.status);
  console.log(JSON.stringify({ level: 'error', msg: 'unhandled', name: e && e.name, path }));
  return respond({ code: 'SERVER_ERROR' }, 500);
}
export async function readJson(request, max = 16384) {
  if (!/^application\/json(\s*;|$)/i.test(request.headers.get('content-type') || '')) fail('UNSUPPORTED_MEDIA_TYPE', 415);
  const raw = await request.text();
  if (raw.length > max) fail('PAYLOAD_TOO_LARGE', 413);
  let value;
  try { value = JSON.parse(raw); } catch { fail('INVALID_BODY', 400); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('INVALID_BODY', 400);
  return value;
}
/** Defesa CSRF para o cookie ambiente do Cloudflare Access: cabeçalho customizado + Origin/Sec-Fetch-Site. */
export function assertSafeMutation(request) {
  if (['GET', 'HEAD'].includes(request.method)) return;
  if (request.headers.get('x-requested-with') !== 'ofertafiliado') fail('CSRF_BLOCKED', 403);
  const origin = request.headers.get('origin');
  if (origin) {
    let o;
    try { o = new URL(origin); } catch { fail('CSRF_BLOCKED', 403); }
    if (o.host !== new URL(request.url).host) fail('CSRF_BLOCKED', 403);
  }
  const site = request.headers.get('sec-fetch-site');
  if (site && !['same-origin', 'none'].includes(site)) fail('CSRF_BLOCKED', 403);
}
/** Corpo JSON opcional (ações sem payload). */
export async function readOptionalJson(request) {
  const raw = await request.clone().text();
  return raw.trim() === '' ? {} : readJson(request);
}

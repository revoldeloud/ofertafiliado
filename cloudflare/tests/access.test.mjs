import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { verifyAccessJwt, resetAccessCache, normalizeTeamDomain, emailFromRequest } from '../src/access.mjs';
import { reject } from './helpers.mjs';

const TEAM = 'https://time.cloudflareaccess.com', AUD = 'aud-123';
const b64u = (b) => Buffer.from(b).toString('base64url');
let pair, pair2, certsCalls;
async function gen() { return crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']); }
async function sign(keys, kid, claims, alg = 'RS256') {
  const h = b64u(JSON.stringify({ alg, kid, typ: 'JWT' })), p = b64u(JSON.stringify(claims));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${b64u(new Uint8Array(sig))}`;
}
const jwks = async (list) => ({ keys: await Promise.all(list.map(async ([kid, kp]) => ({ kid, kty: 'RSA', alg: 'RS256', ...(await crypto.subtle.exportKey('jwk', kp.publicKey)) }))) });
const NOW = Date.parse('2026-11-13T12:00:00Z');
const claims = (o = {}) => ({ iss: TEAM, aud: [AUD], email: 'Alice@Example.test', exp: NOW / 1000 + 600, iat: NOW / 1000, ...o });
let served;
const fetchFn = async (url) => { certsCalls++; assert.equal(url, `${TEAM}/cdn-cgi/access/certs`); return new Response(JSON.stringify(await jwks(served))); };
const cfg = (o = {}) => ({ teamDomain: TEAM, aud: AUD, fetchFn, nowMs: NOW, ...o });
beforeEach(async () => { resetAccessCache(); certsCalls = 0; pair ||= await gen(); pair2 ||= await gen(); served = [['k1', pair]]; });

test('aceita JWT válido e normaliza o e-mail', async () => {
  assert.deepEqual(await verifyAccessJwt(await sign(pair, 'k1', claims()), cfg()), { email: 'alice@example.test' });
});
test('rejeita aud, iss, expiração, nbf e e-mail inválidos', async () => {
  for (const c of [claims({ aud: ['outra'] }), claims({ iss: 'https://x.cloudflareaccess.com' }), claims({ exp: NOW / 1000 - 3600 }), claims({ nbf: NOW / 1000 + 3600 }), claims({ email: 'sem-arroba' }), claims({ email: undefined })])
    await reject(verifyAccessJwt(await sign(pair, 'k1', c), cfg()), 'UNAUTHORIZED');
});
test('rejeita assinatura de outra chave, alg diferente de RS256 e token malformado', async () => {
  await reject(verifyAccessJwt(await sign(pair2, 'k1', claims()), cfg()), 'UNAUTHORIZED');
  await reject(verifyAccessJwt(await sign(pair, 'k1', claims(), 'none'), cfg()), 'UNAUTHORIZED');
  for (const t of ['', 'a.b', 'a.b.c', null, undefined]) await reject(verifyAccessJwt(t, cfg()), 'UNAUTHORIZED');
});
test('kid desconhecido provoca uma recarga de chaves (rotação) e depois aceita', async () => {
  const t1 = await sign(pair, 'k1', claims()); await verifyAccessJwt(t1, cfg());
  served = [['k1', pair], ['k2', pair2]];
  const before = certsCalls;
  await reject(verifyAccessJwt(await sign(pair2, 'k2', claims()), cfg()), 'UNAUTHORIZED'); // dentro do intervalo mínimo: não recarrega
  assert.equal(certsCalls, before);
  assert.deepEqual(await verifyAccessJwt(await sign(pair2, 'k2', claims()), cfg({ nowMs: NOW + 120_000 })), { email: 'alice@example.test' }); // após o intervalo mínimo, recarrega e aceita
  assert.ok(certsCalls > before);
});
test('domínio de equipe inválido ou sem configuração é recusado', async () => {
  assert.equal(normalizeTeamDomain('http://x.cloudflareaccess.com'), null);
  assert.equal(normalizeTeamDomain('https://evil.example.com'), null);
  assert.equal(normalizeTeamDomain('https://time.cloudflareaccess.com:8443'), null);
  await reject(verifyAccessJwt('a.b.c', cfg({ teamDomain: 'https://evil.example.com' })), 'AUTH_NOT_CONFIGURED');
  await reject(verifyAccessJwt('a.b.c', cfg({ aud: '' })), 'AUTH_NOT_CONFIGURED');
});
test('falha ao obter chaves resulta em 503, nunca em aceitação', async () => {
  await reject(verifyAccessJwt(await sign(pair, 'k1', claims()), cfg({ fetchFn: async () => new Response('x', { status: 500 }) })), 'AUTH_UNAVAILABLE');
});
test('bypass de desenvolvimento só funciona em development + localhost', async () => {
  const deps = { fetch: fetchFn, now: () => new Date(NOW) };
  const dev = { ENVIRONMENT: 'development', DEV_AUTH_EMAIL: 'Dev@Example.test' };
  assert.equal(await emailFromRequest(new Request('http://localhost:8787/v1/me'), dev, deps), 'dev@example.test');
  await reject(emailFromRequest(new Request('https://app.example.com/v1/me'), dev, deps), 'UNAUTHORIZED');
  await reject(emailFromRequest(new Request('http://localhost/v1/me'), { ENVIRONMENT: 'production', DEV_AUTH_EMAIL: 'x@y.zz' }, deps), 'UNAUTHORIZED');
  await reject(emailFromRequest(new Request('http://localhost/v1/me'), { DEV_AUTH_EMAIL: 'x@y.zz' }, deps), 'UNAUTHORIZED');
});

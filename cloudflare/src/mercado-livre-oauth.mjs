import { fail } from './errors.mjs';
import { requireRole } from './guards.mjs';
import { encryptSecret, decryptSecret } from './secrets.mjs';
import { mlRequest } from './adapters/mercadolivre.mjs';
import { saveConnection } from './connections.mjs';

const CALLBACK = '/v1/oauth/mercado_livre/callback';
const aad = (org, hash) => `ml-oauth:${org}:${hash}`;
function appOrigin(env) {
  const value = typeof env.PUBLIC_APP_ORIGIN === 'string' ? env.PUBLIC_APP_ORIGIN.replace(/\/$/, '') : '';
  try { const parsed = new URL(value); return parsed.origin === value && parsed.protocol === 'https:' ? value : null; }
  catch { return null; }
}
const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function hash(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((n) => n.toString(16).padStart(2, '0')).join('');
}
function appCredentials(input) {
  const client_id = typeof input?.client_id === 'string' ? input.client_id.trim() : '';
  const client_secret = typeof input?.client_secret === 'string' ? input.client_secret.trim() : '';
  if (!/^\d{4,64}$/.test(client_id) || !/^\S{8,256}$/.test(client_secret)) fail('INVALID_CREDENTIALS', 400);
  return { client_id, client_secret };
}

/** Gera state imprevisível, vinculado ao proprietário e à organização; credenciais ficam cifradas até o callback. */
export async function beginMercadoLivreOAuth(env, deps, identity, org, input, requestUrl) {
  await requireRole(env.DB, identity, org, 'owner');
  const configuredOrigin = appOrigin(env);
  let requestOrigin;
  try { requestOrigin = new URL(requestUrl).origin; } catch { fail('OAUTH_NOT_CONFIGURED', 503); }
  if (!configuredOrigin || requestOrigin !== configuredOrigin) fail('OAUTH_NOT_CONFIGURED', 503);
  const credentials = appCredentials(input);
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const state = base64url(bytes), stateHash = await hash(state);
  const callback = `${configuredOrigin}${CALLBACK}`;
  const encrypted = await encryptSecret(env, JSON.stringify({ ...credentials, callback }), aad(org, stateHash));
  const now = deps.now(), expires = new Date(now.getTime() + 10 * 60_000).toISOString();
  await env.DB.prepare('DELETE FROM mercado_livre_oauth_states WHERE expires_at<=?').bind(now.toISOString()).run();
  await env.DB.prepare('INSERT INTO mercado_livre_oauth_states(state_hash,organization_id,user_id,encrypted_context,expires_at) VALUES(?,?,?,?,?)')
    .bind(stateHash, org, identity.userId, encrypted, expires).run();
  const auth = new URL('https://auth.mercadolivre.com.br/authorization');
  auth.search = new URLSearchParams({ response_type: 'code', client_id: credentials.client_id, redirect_uri: callback, state }).toString();
  return { authorization_url: auth.toString(), redirect_uri: callback, expires_at: expires };
}

/** Consome state uma única vez e troca o código no backend sem expor segredo/token ao navegador. */
export async function finishMercadoLivreOAuth(env, deps, identity, requestUrl) {
  const url = new URL(requestUrl), state = url.searchParams.get('state'), code = url.searchParams.get('code');
  const configuredOrigin = appOrigin(env);
  if (!configuredOrigin || url.origin !== configuredOrigin) fail('OAUTH_NOT_CONFIGURED', 503);
  if (!state || !/^[A-Za-z0-9_-]{40,50}$/.test(state)) fail('OAUTH_STATE_INVALID', 400);
  const stateHash = await hash(state), now = deps.now().toISOString();
  const row = await env.DB.prepare('DELETE FROM mercado_livre_oauth_states WHERE state_hash=? AND user_id=? AND expires_at>? RETURNING organization_id,user_id,encrypted_context')
    .bind(stateHash, identity.userId, now).first();
  if (!row) fail('OAUTH_STATE_INVALID', 400);
  await requireRole(env.DB, identity, row.organization_id, 'owner');
  const { value } = await decryptSecret(env, row.encrypted_context, aad(row.organization_id, stateHash));
  const context = JSON.parse(value);
  if (url.searchParams.has('error')) fail('OAUTH_DENIED', 400);
  if (!code || code.length > 2048) fail('OAUTH_CODE_INVALID', 400);
  const token = await mlRequest(env, deps, null, '/oauth/token', {
    grant_type: 'authorization_code', client_id: context.client_id, client_secret: context.client_secret,
    code, redirect_uri: context.callback,
  });
  if (typeof token.access_token !== 'string' || typeof token.refresh_token !== 'string') fail('PROVIDER_FAILURE', 502);
  const result = await saveConnection(env, deps, identity, row.organization_id, 'mercado_livre', {
    access_token: token.access_token, refresh_token: token.refresh_token,
    client_id: context.client_id, client_secret: context.client_secret,
  });
  return { organization_id: row.organization_id, result };
}

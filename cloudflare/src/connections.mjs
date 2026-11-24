import { fail } from './errors.mjs';
import { requireRole, OWNER } from './guards.mjs';
import { auditIfChanged } from './audit.mjs';
import { encryptSecret, decryptSecret } from './secrets.mjs';
import { whatsappSession } from './whatsapp.mjs';
import { mlRequest } from './adapters/mercadolivre.mjs';
import { ts } from './time.mjs';
import { searchShopee } from './adapters/shopee.mjs';
import { searchAliExpress } from './adapters/aliexpress.mjs';
import { getMe, TelegramError } from './adapters/telegram.mjs';

export const PROVIDERS = ['shopee', 'telegram', 'whatsapp_cloudflare', 'mercado_livre', 'aliexpress'];
const aad = (org, provider) => `conn:${org}:${provider}`;

function parseCredentials(provider, input, env) {
  const s = (v, re) => {
    if (typeof v !== 'string') return null;
    const normalized = v.trim();
    return re.test(normalized) ? normalized : null;
  };
  if (provider === 'shopee') {
    const app_id = s(input.app_id, /^[A-Za-z0-9_-]{3,64}$/), secret = s(input.secret, /^\S{8,256}$/);
    if (!app_id || !secret) fail('INVALID_CREDENTIALS', 400);
    return { app_id, secret };
  }
  if (provider === 'whatsapp_cloudflare') return { unofficial_risk_accepted: input.unofficial_risk_accepted === true };
  if (provider === 'aliexpress') {
    const app_key = s(input.app_key, /^[A-Za-z0-9_-]{3,64}$/), app_secret = s(input.app_secret, /^\S{8,256}$/), tracking_id = s(input.tracking_id, /^[A-Za-z0-9_-]{1,80}$/);
    if (!app_key || !app_secret || !tracking_id) fail('INVALID_CREDENTIALS', 400);
    return { app_key, app_secret, tracking_id };
  }
  if (provider === 'mercado_livre') {
    const access_token = s(input.access_token, /^\S{10,2048}$/);
    const client_id = s(input.client_id, /^\d{4,64}$/), client_secret = s(input.client_secret, /^\S{8,256}$/), refresh_token = s(input.refresh_token, /^\S{8,2048}$/);
    if (!access_token || (refresh_token && (!client_id || !client_secret))) fail('INVALID_CREDENTIALS', 400);
    return { access_token, ...(refresh_token ? { client_id,client_secret,refresh_token } : {}) };
  }
  const bot_token = s(input.bot_token, /^\d{6,12}:[A-Za-z0-9_-]{30,60}$/);
  if (!bot_token) fail('INVALID_CREDENTIALS', 400);
  return { bot_token };
}
/** Nunca retorna credenciais: apenas estado. */
export async function listConnections(db, identity, org) {
  await requireRole(db, identity, org);
  const r = await db.prepare('SELECT id,provider,status,last_verified_at,last_error,created_at FROM connections WHERE organization_id=? ORDER BY provider').bind(org).all();
  return r.results;
}
/** Uso interno (já autorizado pelo chamador). Reencripta com a chave atual se a anterior foi usada. */
export async function getCredentials(env, org, provider) {
  const row = await env.DB.prepare('SELECT encrypted_credentials FROM connections WHERE organization_id=? AND provider=?').bind(org, provider).first();
  if (!row || !row.encrypted_credentials) fail('NOT_CONFIGURED', 424);
  const { value, usedPrevious } = await decryptSecret(env, row.encrypted_credentials, aad(org, provider));
  if (usedPrevious) {
    const fresh = await encryptSecret(env, value, aad(org, provider));
    await env.DB.prepare('UPDATE connections SET encrypted_credentials=? WHERE organization_id=? AND provider=? AND encrypted_credentials=?').bind(fresh, org, provider, row.encrypted_credentials).run();
  }
  return JSON.parse(value);
}
export async function replaceCredentials(env, org, provider, previous, next) {
  const row = await env.DB.prepare('SELECT encrypted_credentials FROM connections WHERE organization_id=? AND provider=?').bind(org,provider).first();
  if (!row) fail('NOT_CONFIGURED',424);
  const current = JSON.parse((await decryptSecret(env,row.encrypted_credentials,aad(org,provider))).value);
  if (current.access_token !== previous.access_token) return false;
  const blob = await encryptSecret(env,JSON.stringify(next),aad(org,provider));
  const result = await env.DB.prepare('UPDATE connections SET encrypted_credentials=? WHERE organization_id=? AND provider=? AND encrypted_credentials=?').bind(blob,org,provider,row.encrypted_credentials).run();
  return result.meta.changes === 1;
}
async function probe(env, deps, org, provider) {
  if (provider === 'whatsapp_cloudflare') { const state=await whatsappSession(env,org,'/status'); if(state.state!=='connected') fail('WHATSAPP_DISCONNECTED',424); return; }
  const creds = await getCredentials(env, org, provider);
  if (provider === 'mercado_livre') { await mlRequest(env, deps, creds.access_token, '/users/me'); return; }
  if (provider === 'aliexpress') { await searchAliExpress(env, deps, creds, { keyword: 'oferta', page: 1, limit: 1 }); return; }
  if (provider === 'telegram') { await getMe(env, deps, creds.bot_token); return; }
  await searchShopee({ env, deps, appId: creds.app_id, secret: creds.secret, keyword: null, limit: 1 });
}
const errorCode = (e) => String(e instanceof TelegramError ? e.code : (e && e.code) || 'PROVIDER_FAILURE').slice(0, 60);

/** Testa a conexão com o provedor e registra o resultado (verified | error). */
export async function verifyConnection(env, deps, identity, org, provider) {
  await requireRole(env.DB, identity, org, 'owner');
  if (!PROVIDERS.includes(provider)) fail('NOT_FOUND', 404);
  const expected = await env.DB.prepare('SELECT encrypted_credentials FROM connections WHERE organization_id=? AND provider=?').bind(org,provider).first();
  let status = 'verified', error = null;
  try { await probe(env, deps, org, provider); } catch (e) {
    if (e && e.code === 'NOT_CONFIGURED') throw e;
    status = 'error'; error = errorCode(e);
  }
  const now = ts(deps.now());
  const result = await env.DB.batch([
    env.DB.prepare(`UPDATE connections SET status=?,last_verified_at=?,last_error=? WHERE organization_id=? AND provider=? AND encrypted_credentials=? AND ${OWNER}`).bind(status, status === 'verified' ? now : null, error, org, provider, expected?.encrypted_credentials ?? null, identity.userId, org),
    auditIfChanged(env.DB, org, identity.userId, `connection.${status}`, 'connection', provider),
  ]);
  if(!result[0].meta.changes) { await requireRole(env.DB,identity,org,'owner'); fail('CONNECTION_CHANGED',409); }
  return { provider, status, last_error: error };
}
export async function saveConnection(env, deps, identity, org, provider, input) {
  await requireRole(env.DB, identity, org, 'owner');
  if (!PROVIDERS.includes(provider)) fail('NOT_FOUND', 404);
  const creds = parseCredentials(provider, input || {}, env);
  const blob = await encryptSecret(env, JSON.stringify(creds), aad(org, provider));
  const r = await env.DB.batch([
    env.DB.prepare(`INSERT INTO connections(id,organization_id,provider,status,encrypted_credentials) SELECT ?,?,?,'configured',? WHERE ${OWNER} ON CONFLICT(organization_id,provider) DO UPDATE SET encrypted_credentials=excluded.encrypted_credentials,status='configured',last_error=NULL,last_verified_at=NULL`)
      .bind(crypto.randomUUID(), org, provider, blob, identity.userId, org),
    auditIfChanged(env.DB, org, identity.userId, 'connection.saved', 'connection', provider),
    ...(['telegram','whatsapp_cloudflare'].includes(provider) ? [env.DB.prepare(`UPDATE destinations SET enabled=0,verified_at=NULL,last_error='CONNECTION_CHANGED' WHERE organization_id=? AND channel=? AND ${OWNER}`).bind(org, provider === 'whatsapp_cloudflare' ? 'whatsapp' : 'telegram', identity.userId, org)] : []),
  ]);
  if (!r[0].meta.changes) fail('FORBIDDEN', 403);
  return verifyConnection(env, deps, identity, org, provider);
}
export async function deleteConnection(env, identity, org, provider) {
  await requireRole(env.DB, identity, org, 'owner');
  if (!PROVIDERS.includes(provider)) fail('NOT_FOUND', 404);
  const r = await env.DB.batch([
    env.DB.prepare(`DELETE FROM connections WHERE organization_id=? AND provider=? AND ${OWNER}`).bind(org, provider, identity.userId, org),
    auditIfChanged(env.DB, org, identity.userId, 'connection.deleted', 'connection', provider),
    ...(['telegram','whatsapp_cloudflare'].includes(provider) ? [env.DB.prepare("UPDATE destinations SET enabled=0,last_error='CONNECTION_DELETED' WHERE organization_id=? AND channel=? AND enabled=1").bind(org, provider === 'whatsapp_cloudflare' ? 'whatsapp' : 'telegram')] : []),
  ]);
  if (!r[0].meta.changes) fail('NOT_FOUND', 404);
  return { deleted: true };
}
/** Marca a conexão com erro (ex.: token revogado) para bloquear envios até nova verificação. */
export const markConnectionError = (db, org, provider, code) =>
  db.prepare("UPDATE connections SET status='error',last_error=? WHERE organization_id=? AND provider=?").bind(code, org, provider);


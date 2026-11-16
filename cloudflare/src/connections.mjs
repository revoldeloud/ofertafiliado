import { fail } from './errors.mjs';
import { requireRole, OWNER } from './guards.mjs';
import { auditIfChanged } from './audit.mjs';
import { encryptSecret, decryptSecret } from './secrets.mjs';
import { ts } from './time.mjs';
import { searchShopee } from './adapters/shopee.mjs';
import { getMe, TelegramError } from './adapters/telegram.mjs';

export const PROVIDERS = ['shopee', 'telegram'];
const aad = (org, provider) => `conn:${org}:${provider}`;

function parseCredentials(provider, input) {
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
async function probe(env, deps, org, provider) {
  const creds = await getCredentials(env, org, provider);
  if (provider === 'telegram') { await getMe(env, deps, creds.bot_token); return; }
  await searchShopee({ env, deps, appId: creds.app_id, secret: creds.secret, keyword: null, limit: 1 });
}
const errorCode = (e) => String(e instanceof TelegramError ? e.code : (e && e.code) || 'PROVIDER_FAILURE').slice(0, 60);

/** Testa a conexão com o provedor e registra o resultado (verified | error). */
export async function verifyConnection(env, deps, identity, org, provider) {
  await requireRole(env.DB, identity, org, 'owner');
  if (!PROVIDERS.includes(provider)) fail('NOT_FOUND', 404);
  let status = 'verified', error = null;
  try { await probe(env, deps, org, provider); } catch (e) {
    if (e && e.code === 'NOT_CONFIGURED') throw e;
    status = 'error'; error = errorCode(e);
  }
  const now = ts(deps.now());
  await env.DB.batch([
    env.DB.prepare(`UPDATE connections SET status=?,last_verified_at=?,last_error=? WHERE organization_id=? AND provider=? AND ${OWNER}`).bind(status, status === 'verified' ? now : null, error, org, provider, identity.userId, org),
    auditIfChanged(env.DB, org, identity.userId, `connection.${status}`, 'connection', provider),
  ]);
  return { provider, status, last_error: error };
}
export async function saveConnection(env, deps, identity, org, provider, input) {
  await requireRole(env.DB, identity, org, 'owner');
  if (!PROVIDERS.includes(provider)) fail('NOT_FOUND', 404);
  const creds = parseCredentials(provider, input || {});
  const blob = await encryptSecret(env, JSON.stringify(creds), aad(org, provider));
  const r = await env.DB.batch([
    env.DB.prepare(`INSERT INTO connections(id,organization_id,provider,status,encrypted_credentials) SELECT ?,?,?,'configured',? WHERE ${OWNER} ON CONFLICT(organization_id,provider) DO UPDATE SET encrypted_credentials=excluded.encrypted_credentials,status='configured',last_error=NULL,last_verified_at=NULL`)
      .bind(crypto.randomUUID(), org, provider, blob, identity.userId, org),
    auditIfChanged(env.DB, org, identity.userId, 'connection.saved', 'connection', provider),
    ...(provider === 'telegram' ? [env.DB.prepare(`UPDATE destinations SET enabled=0,verified_at=NULL,last_error='CONNECTION_CHANGED' WHERE organization_id=? AND channel='telegram' AND ${OWNER}`).bind(org, identity.userId, org)] : []),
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
    ...(provider === 'telegram' ? [env.DB.prepare("UPDATE destinations SET enabled=0,last_error='CONNECTION_DELETED' WHERE organization_id=? AND channel='telegram' AND enabled=1").bind(org)] : []),
  ]);
  if (!r[0].meta.changes) fail('NOT_FOUND', 404);
  return { deleted: true };
}
/** Marca a conexão com erro (ex.: token revogado) para bloquear envios até nova verificação. */
export const markConnectionError = (db, org, provider, code) =>
  db.prepare("UPDATE connections SET status='error',last_error=? WHERE organization_id=? AND provider=?").bind(code, org, provider);

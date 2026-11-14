import { fail } from './errors.mjs';
const enc = new TextEncoder(), dec = new TextDecoder();
const toB64 = (u8) => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s); };
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function importKey(b64) {
  let raw;
  try { raw = fromB64(b64); } catch { fail('ENCRYPTION_NOT_CONFIGURED', 503); }
  if (raw.length !== 32) fail('ENCRYPTION_NOT_CONFIGURED', 503);
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
/** AES-256-GCM; `aad` vincula o segredo ao recurso (org+provedor), impedindo troca de linhas. */
export async function encryptSecret(env, plaintext, aad) {
  if (!env.ENCRYPTION_KEY) fail('ENCRYPTION_NOT_CONFIGURED', 503);
  const key = await importKey(env.ENCRYPTION_KEY);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, enc.encode(plaintext)));
  return `v1.${toB64(iv)}.${toB64(ct)}`;
}
/** Tenta a chave atual e, para rotação, ENCRYPTION_KEY_PREVIOUS. */
export async function decryptSecret(env, blob, aad) {
  const parts = String(blob || '').split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') fail('SECRET_CORRUPT', 500);
  const iv = fromB64(parts[1]), ct = fromB64(parts[2]);
  const candidates = [['current', env.ENCRYPTION_KEY], ['previous', env.ENCRYPTION_KEY_PREVIOUS]].filter(([, k]) => k);
  if (!candidates.length) fail('ENCRYPTION_NOT_CONFIGURED', 503);
  for (const [which, k] of candidates) {
    try {
      const key = await importKey(k);
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, ct);
      return { value: dec.decode(pt), usedPrevious: which === 'previous' };
    } catch (e) { if (e && e.code) throw e; }
  }
  fail('SECRET_CORRUPT', 500);
}

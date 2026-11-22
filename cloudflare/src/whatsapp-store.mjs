import { decodeTokenRow, encodeTokenRow, rowKey, signedTimestamp } from '@oxidezap/baileyrs/lib/Utils/atomic-store.js';
import { decryptSecret, encryptSecret } from './secrets.mjs';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Encrypted Baileys store with the atomic callbacks required by baileyrs. */
export function createWhatsAppStore(storage, env, objectId) {
  const aad = (namespace, key) => `wa-session:${objectId}:${namespace}:${key}`;
  const encode = (value) => {
    let out = '';
    for (const byte of value) out += String.fromCharCode(byte);
    return btoa(out);
  };
  const decode = (value) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
  const storageKey = (namespace, key) => `${namespace}:${key}`;
  const atomicParts = (key) => JSON.parse(key);
  const atomicKey = (key) => storageKey(...atomicParts(key));
  const readAtomic = async (txn, key) => {
    const value = await txn.get(atomicKey(key));
    const [namespace, itemKey] = atomicParts(key);
    return value ? decode((await decryptSecret(env, value, aad(namespace, itemKey))).value) : null;
  };
  const writeAtomic = async (txn, key, value) => {
    const [namespace, itemKey] = atomicParts(key);
    return txn.put(atomicKey(key), await encryptSecret(env, encode(value), aad(namespace, itemKey)));
  };
  const updateIndexValues = async (txn, key, mutate) => {
    const current = await readAtomic(txn, rowKey('meta', key));
    const index = current ? JSON.parse(decoder.decode(current)) : [];
    if (!Array.isArray(index) || index.some((item) => typeof item !== 'string')) throw new TypeError('Invalid WhatsApp storage index');
    const next = new Set(index);
    mutate(next);
    await writeAtomic(txn, rowKey('meta', key), encoder.encode(JSON.stringify([...next])));
  };
  const readTcToken = async (txn, jid) => {
    const value = await readAtomic(txn, rowKey('tc_token', jid));
    return value ? { ...decodeTokenRow(value), exists: true } : { token: [], token_timestamp: 0n, sender_timestamp: null, exists: false };
  };

  return {
    async get(namespace, key) {
      const value = await storage.get(storageKey(namespace, key));
      if (!value) return null;
      return decode((await decryptSecret(env, value, aad(namespace, key))).value);
    },
    async set(namespace, key, value) {
      await storage.transaction((txn) => writeAtomic(txn, rowKey(namespace, key), value));
    },
    async delete(namespace, key) {
      await storage.transaction((txn) => txn.delete(atomicKey(rowKey(namespace, key))));
    },
    async setMany(namespace, entries) {
      await storage.transaction(async (txn) => {
        for (const [key, value] of entries) await writeAtomic(txn, rowKey(namespace, key), value);
      });
    },
    async getMany(namespace, keys) {
      return (await Promise.all(keys.map(async (key) => {
        const value = await storage.get(storageKey(namespace, key));
        return [key, value ? decode((await decryptSecret(env, value, aad(namespace, key))).value) : null];
      }))).filter(([, value]) => value);
    },
    async listKeys(namespace, prefix = '') {
      const values = await storage.list({ prefix: `${namespace}:${prefix}` });
      return [...values.keys()].map((key) => key.slice(namespace.length + 1));
    },
    async commitPatch(name, state, removedKeys, added, maintainIndex) {
      await storage.transaction(async (txn) => {
        for (const key of removedKeys) await txn.delete(atomicKey(rowKey('mutation_mac', key)));
        for (const [key, value] of added) await writeAtomic(txn, rowKey('mutation_mac', key), value);
        await writeAtomic(txn, rowKey('sync_version', name), state);
        if (maintainIndex) {
          await updateIndexValues(txn, 'mutation_mac_keys', (index) => {
            for (const key of removedKeys) index.delete(key);
            for (const [key] of added) index.add(key);
          });
        }
      });
    },
    async touchTcTokenSenderTimestamp(jid, senderTimestamp) {
      const incoming = signedTimestamp(senderTimestamp);
      await storage.transaction(async (txn) => {
        const row = await readTcToken(txn, jid);
        if (!row.exists) row.token_timestamp = incoming;
        if (row.sender_timestamp === null || incoming > row.sender_timestamp) row.sender_timestamp = incoming;
        await writeAtomic(txn, rowKey('tc_token', jid), encodeTokenRow(row));
        await updateIndexValues(txn, 'tc_token_jids', (index) => index.add(jid));
      });
    },
    async storeReceivedTcToken(jid, token, tokenTimestamp) {
      const incoming = signedTimestamp(tokenTimestamp);
      const snapshot = [...token];
      await storage.transaction(async (txn) => {
        const row = await readTcToken(txn, jid);
        if (row.token.length === 0 || incoming >= row.token_timestamp) {
          row.token = snapshot;
          row.token_timestamp = incoming;
        }
        await writeAtomic(txn, rowKey('tc_token', jid), encodeTokenRow(row));
        await updateIndexValues(txn, 'tc_token_jids', (index) => index.add(jid));
      });
    }
  };
}

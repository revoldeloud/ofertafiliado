import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertStoreCallbacks, decodeTokenRow } from '@oxidezap/baileyrs/lib/Utils/atomic-store.js';
import { createWhatsAppStore } from '../src/whatsapp-store.mjs';

class MemoryStorage {
  values = new Map();
  async get(key) { return this.values.get(key); }
  async put(key, value) { this.values.set(key, value); }
  async delete(key) { return this.values.delete(key); }
  async list({ prefix }) { return new Map([...this.values].filter(([key]) => key.startsWith(prefix))); }
  async transaction(callback) {
    const draft = new Map(this.values);
    const tx = {
      get: async (key) => draft.get(key),
      put: async (key, value) => { draft.set(key, value); },
      delete: async (key) => draft.delete(key)
    };
    const result = await callback(tx);
    this.values = draft;
    return result;
  }
}

const env = { ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64') };
const bytes = (value) => new TextEncoder().encode(value);
const text = (value) => new TextDecoder().decode(value);

test('store implemente o contrato Baileys e cifra cada registro por organização', async () => {
  const storage = new MemoryStorage();
  const store = createWhatsAppStore(storage, env, 'org-a');
  assertStoreCallbacks(store);
  await store.set('device', 'device', bytes('credential-secret'));
  const encrypted = [...storage.values.values()][0];
  assert.ok(encrypted.startsWith('v1.'));
  assert.ok(!encrypted.includes('credential-secret'));
  assert.equal(text(await store.get('device', 'device')), 'credential-secret');
  await assert.rejects(() => createWhatsAppStore(storage, env, 'org-b').get('device', 'device'));
});

test('commitPatch atualiza sync version, chaves e índice numa transação', async () => {
  const store = createWhatsAppStore(new MemoryStorage(), env, 'org-a');
  await store.commitPatch('critical_block', bytes('version-1'), [], [['mac-a', bytes('A')], ['mac-b', bytes('B')]], true);
  assert.equal(text(await store.get('sync_version', 'critical_block')), 'version-1');
  assert.equal(text(await store.get('mutation_mac', 'mac-a')), 'A');
  assert.deepEqual(JSON.parse(text(await store.get('meta', 'mutation_mac_keys'))), ['mac-a', 'mac-b']);
  await store.commitPatch('critical_block', bytes('version-2'), ['mac-a'], [['mac-b', bytes('B2')]], true);
  assert.equal(await store.get('mutation_mac', 'mac-a'), null);
  assert.equal(text(await store.get('mutation_mac', 'mac-b')), 'B2');
  assert.deepEqual(JSON.parse(text(await store.get('meta', 'mutation_mac_keys'))), ['mac-b']);
});

test('TC tokens preservam i64 e unem timestamps sem regressão', async () => {
  const store = createWhatsAppStore(new MemoryStorage(), env, 'org-a');
  const jid = '5511999999999@s.whatsapp.net';
  await store.touchTcTokenSenderTimestamp(jid, '9223372036854775000');
  await store.storeReceivedTcToken(jid, Uint8Array.from([1, 2, 255]), '9223372036854775001');
  await store.touchTcTokenSenderTimestamp(jid, '9223372036854774999');
  const row = decodeTokenRow(await store.get('tc_token', jid));
  assert.deepEqual(row.token, [1, 2, 255]);
  assert.equal(row.token_timestamp, 9223372036854775001n);
  assert.equal(row.sender_timestamp, 9223372036854775000n);
  assert.deepEqual(JSON.parse(text(await store.get('meta', 'tc_token_jids'))), [jid]);
});

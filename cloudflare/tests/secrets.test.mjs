import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encryptSecret, decryptSecret } from '../src/secrets.mjs';
import { reject } from './helpers.mjs';
const k = (n) => Buffer.alloc(32, n).toString('base64');
test('cifra e decifra; texto cifrado não contém o segredo e varia por IV', async () => {
  const env = { ENCRYPTION_KEY: k(1) };
  const a = await encryptSecret(env, 'token-secreto', 'x'), b = await encryptSecret(env, 'token-secreto', 'x');
  assert.notEqual(a, b); assert.ok(!a.includes('token-secreto'));
  assert.deepEqual(await decryptSecret(env, a, 'x'), { value: 'token-secreto', usedPrevious: false });
});
test('AAD errado, adulteração e chave errada falham', async () => {
  const env = { ENCRYPTION_KEY: k(1) }, blob = await encryptSecret(env, 's', 'org1');
  await reject(decryptSecret(env, blob, 'org2'), 'SECRET_CORRUPT');
  const parts = blob.split('.'); parts[2] = parts[2].slice(0, -4) + 'AAAA';
  await reject(decryptSecret(env, parts.join('.'), 'org1'), 'SECRET_CORRUPT');
  await reject(decryptSecret({ ENCRYPTION_KEY: k(2) }, blob, 'org1'), 'SECRET_CORRUPT');
});
test('rotação: chave anterior ainda decifra e é sinalizada', async () => {
  const old = await encryptSecret({ ENCRYPTION_KEY: k(1) }, 's', 'a');
  const r = await decryptSecret({ ENCRYPTION_KEY: k(2), ENCRYPTION_KEY_PREVIOUS: k(1) }, old, 'a');
  assert.deepEqual(r, { value: 's', usedPrevious: true });
});
test('sem chave ou com chave de tamanho inválido: erro explícito', async () => {
  await reject(encryptSecret({}, 's', 'a'), 'ENCRYPTION_NOT_CONFIGURED');
  await reject(encryptSecret({ ENCRYPTION_KEY: Buffer.alloc(16).toString('base64') }, 's', 'a'), 'ENCRYPTION_NOT_CONFIGURED');
});

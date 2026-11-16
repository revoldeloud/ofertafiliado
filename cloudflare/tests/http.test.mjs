import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, readOptionalJson, assertSafeMutation } from '../src/http.mjs';

const request = (body, headers = {}) => new Request('https://app.example/v1/test', { method: 'POST', body, headers: { 'content-type': 'application/json', ...headers }, ...(body instanceof ReadableStream ? { duplex: 'half' } : {}) });
test('JSON limita bytes UTF-8 e corpos opcionais sem Content-Length', async () => {
  for (const read of [readJson, readOptionalJson]) {
    await assert.rejects(read(request(JSON.stringify({ value: 'á'.repeat(9000) }))), (e) => e.code === 'PAYLOAD_TOO_LARGE');
    assert.deepEqual(await read(request('{"ok":true}')), { ok: true });
    await assert.rejects(read(request('[]')), (e) => e.code === 'INVALID_BODY');
  }
  assert.deepEqual(await readOptionalJson(request('')), {});
});
test('stream grande é cancelado antes de ser inteiro armazenado', async () => {
  let cancelled = false;
  const body = new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(8192)); }, cancel() { cancelled = true; } });
  await assert.rejects(readJson(request(body)), (e) => e.code === 'PAYLOAD_TOO_LARGE');
  assert.equal(cancelled, true);
});
test('CSRF rejeita Origin com protocolo diferente no mesmo host', () => {
  assert.throws(() => assertSafeMutation(request('{}', { origin: 'http://app.example', 'x-requested-with': 'ofertafiliado' })), (e) => e.code === 'CSRF_BLOCKED');
});

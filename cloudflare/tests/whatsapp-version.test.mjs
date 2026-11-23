import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchWhatsAppWebVersion } from '../src/whatsapp-version.mjs';

test('usa revisão atual obtida do service worker do WhatsApp Web', async () => {
  let request;
  const version = await fetchWhatsAppWebVersion(async (url, init) => {
    request = { url, init };
    return new Response('self.__cfg = {"client_revision": 1044006379};', { status: 200 });
  });
  assert.deepEqual(version, [2, 3000, 1044006379]);
  assert.equal(request.url, 'https://web.whatsapp.com/sw.js');
  assert.equal(request.init.redirect, 'follow');
  assert.ok(request.init.signal);
});

test('não conecta usando uma versão antiga se a revisão atual não puder ser consultada', async () => {
  await assert.rejects(() => fetchWhatsAppWebVersion(async () => new Response('unavailable', { status: 503 })), (error) => error.code === 'WHATSAPP_VERSION_UNAVAILABLE' && error.reason === 'HTTP_503');
  await assert.rejects(() => fetchWhatsAppWebVersion(async () => { throw new TypeError('network'); }), (error) => error.code === 'WHATSAPP_VERSION_UNAVAILABLE' && error.reason === 'NETWORK_OR_TIMEOUT');
  await assert.rejects(() => fetchWhatsAppWebVersion(async () => new Response('no revision here', { status: 200 })), (error) => error.code === 'WHATSAPP_VERSION_UNAVAILABLE' && error.reason === 'REVISION_MISSING');
});

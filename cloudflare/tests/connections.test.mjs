import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveConnection, listConnections, verifyConnection, deleteConnection, getCredentials } from '../src/connections.mjs';
import { addDestination, updateDestination, testDestination, reverifyDestination, listDestinations } from '../src/destinations.mjs';
import { makeCtx, count, reject, TOKEN, SHOPEE } from './helpers.mjs';

const shopee = { app_id: SHOPEE.appId, secret: SHOPEE.secret }, tg = { bot_token: TOKEN };

test('credenciais coladas normalizam apenas espaços externos', async () => {
  const { env, deps, alice } = makeCtx();
  assert.equal((await saveConnection(env, deps, alice, 'a', 'shopee', { app_id: ` \t${SHOPEE.appId}\n`, secret: `\r\n${SHOPEE.secret} ` })).status, 'verified');
  assert.deepEqual(await getCredentials(env, 'a', 'shopee'), shopee);
  assert.equal((await saveConnection(env, deps, alice, 'a', 'telegram', { bot_token: ` ${TOKEN}\n` })).status, 'verified');
  assert.deepEqual(await getCredentials(env, 'a', 'telegram'), tg);
  await reject(saveConnection(env, deps, alice, 'a', 'shopee', { app_id: SHOPEE.appId, secret: 'segredo com espacos' }), 'INVALID_CREDENTIALS');
  await reject(saveConnection(env, deps, alice, 'a', 'shopee', { app_id: ' \n', secret: SHOPEE.secret }), 'INVALID_CREDENTIALS');
});

test('pausa global bloqueia também mensagens de teste do destino', async () => {
  const { env, deps, alice, world } = makeCtx();
  await saveConnection(env, deps, alice, 'a', 'telegram', tg);
  const d = await addDestination(env, deps, alice, 'a', { channel: 'telegram', chat: '@canalofertas' });
  env.DB.raw.exec("UPDATE organizations SET publishing_enabled=0 WHERE id='a'");
  await reject(testDestination(env, deps, alice, 'a', d.id), 'PUBLISHING_PAUSED');
  assert.equal(world.telegram.sent.length, 0);
});

test('teste de destino tem reserva atômica e quota diária', async () => {
  const { env, deps, alice, world, advance } = makeCtx();
  await saveConnection(env, deps, alice, 'a', 'telegram', tg);
  const d = await addDestination(env, deps, alice, 'a', { channel: 'telegram', chat: '@canalofertas' });
  await updateDestination(env.DB, alice, 'a', d.id, { daily_limit: 1 });
  const results = await Promise.allSettled(Array.from({ length: 3 }, () => testDestination(env, deps, alice, 'a', d.id)));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(world.telegram.sent.length, 1);
  advance(3600_000);
  await reject(testDestination(env, deps, alice, 'a', d.id), 'DESTINATION_TEST_BLOCKED');
  advance(24 * 3600_000);
  assert.deepEqual(await testDestination(env, deps, alice, 'a', d.id), { sent: true });
});
test('credenciais ficam cifradas em repouso e nunca voltam pela API', async () => {
  const { env, deps, alice, world } = makeCtx(); world.shopee.nodes = [];
  const r = await saveConnection(env, deps, alice, 'a', 'telegram', tg);
  assert.equal(r.status, 'verified');
  const row = env.DB.raw.prepare("SELECT encrypted_credentials e FROM connections WHERE provider='telegram'").get();
  assert.ok(row.e.startsWith('v1.') && !row.e.includes(TOKEN) && !row.e.includes('AAAA'));
  assert.ok(!JSON.stringify(await listConnections(env.DB, alice, 'a')).includes(TOKEN));
  assert.deepEqual(await getCredentials(env, 'a', 'telegram'), tg);
});
test('segredo de uma organização não decifra em outra (AAD)', async () => {
  const { env, deps, alice } = makeCtx();
  await saveConnection(env, deps, alice, 'a', 'telegram', tg);
  env.DB.raw.exec("UPDATE connections SET organization_id='b'");
  await assert.rejects(getCredentials(env, 'b', 'telegram'), (e) => e.code === 'SECRET_CORRUPT');
});
test('somente dono gerencia conexões; entradas inválidas são recusadas', async () => {
  const { env, deps, oscar, viewer, bob, alice } = makeCtx();
  await reject(saveConnection(env, deps, oscar, 'a', 'telegram', tg), 'FORBIDDEN');
  await reject(saveConnection(env, deps, viewer, 'a', 'telegram', tg), 'FORBIDDEN');
  await reject(saveConnection(env, deps, bob, 'a', 'telegram', tg), 'NOT_FOUND');
  await reject(saveConnection(env, deps, alice, 'a', 'telegram', { bot_token: 'x' }), 'INVALID_CREDENTIALS');
  await reject(saveConnection(env, deps, alice, 'a', 'shopee', { app_id: 'a', secret: '1' }), 'INVALID_CREDENTIALS');
  await reject(saveConnection(env, deps, alice, 'a', 'amazon', tg), 'NOT_FOUND');
  assert.equal(count(env.DB, 'connections'), 0);
});
test('token inválido no provedor resulta em status error, sem expor o segredo', async () => {
  const { env, deps, alice } = makeCtx();
  const r = await saveConnection(env, deps, alice, 'a', 'telegram', { bot_token: '999999999:' + 'Z'.repeat(35) });
  assert.equal(r.status, 'error'); assert.equal(r.last_error, 'UNAUTHORIZED');
  assert.ok(!JSON.stringify(env.DB.raw.prepare('SELECT * FROM audit_events').all()).includes('ZZZZ'));
});
test('Shopee: credenciais verificadas por busca real mínima', async () => {
  const { env, deps, alice, world } = makeCtx(); world.shopee.nodes = [];
  assert.equal((await saveConnection(env, deps, alice, 'a', 'shopee', shopee)).status, 'verified');
  world.shopee.status = 401;
  assert.equal((await verifyConnection(env, deps, alice, 'a', 'shopee')).last_error, 'PROVIDER_UNAUTHORIZED');
});
test('rotação de chave: uso com chave anterior reencripta com a atual', async () => {
  const { env, deps, alice } = makeCtx();
  await saveConnection(env, deps, alice, 'a', 'telegram', tg);
  const rotated = { ...env, ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'), ENCRYPTION_KEY_PREVIOUS: env.ENCRYPTION_KEY };
  assert.deepEqual(await getCredentials(rotated, 'a', 'telegram'), tg);
  assert.deepEqual(await getCredentials({ ...rotated, ENCRYPTION_KEY_PREVIOUS: undefined }, 'a', 'telegram'), tg);
});
test('destino: valida entrada, permissões do bot e duplicidade; nasce desabilitado', async () => {
  const { env, deps, alice, oscar, world } = makeCtx();
  await reject(addDestination(env, deps, alice, 'a', { channel: 'telegram', chat: '@canalofertas' }), 'NOT_CONFIGURED');
  await saveConnection(env, deps, alice, 'a', 'telegram', tg);
  for (const chat of ['', 'canal', '@a', 'http://x']) await reject(addDestination(env, deps, alice, 'a', { channel: 'telegram', chat }), 'INVALID_DESTINATION');
  await reject(addDestination(env, deps, oscar, 'a', { channel: 'telegram', chat: '@canalofertas' }), 'FORBIDDEN');
  const d = await addDestination(env, deps, alice, 'a', { channel: 'telegram', chat: '@canalofertas' });
  assert.equal(d.external_id, '-1001234567890'); assert.equal(d.enabled, 0); assert.ok(d.verified_at);
  await reject(addDestination(env, deps, alice, 'a', { channel: 'telegram', chat: '-1001234567890' }), 'DESTINATION_EXISTS');
  world.telegram.chats['@semperm'] = { id: -2, type: 'channel', title: 'x', member: { status: 'administrator', can_post_messages: false } };
  await reject(addDestination(env, deps, alice, 'a', { channel: 'telegram', chat: '@semperm' }), 'DESTINATION_NO_PERMISSION');
  assert.equal(count(env.DB, 'destinations'), 1);
});
test('destino: habilitar/limites só dono, teste de envio audita, reverificação falha desabilita', async () => {
  const { env, deps, alice, oscar, world } = makeCtx();
  await saveConnection(env, deps, alice, 'a', 'telegram', tg);
  const d = await addDestination(env, deps, alice, 'a', { channel: 'telegram', chat: '@canalofertas' });
  await reject(updateDestination(env.DB, oscar, 'a', d.id, { enabled: true }), 'FORBIDDEN');
  await reject(updateDestination(env.DB, alice, 'a', d.id, { min_interval_minutes: 1 }), 'INVALID_DESTINATION_UPDATE');
  assert.equal((await updateDestination(env.DB, alice, 'a', d.id, { enabled: true, daily_limit: 5 })).daily_limit, 5);
  assert.deepEqual(await testDestination(env, deps, oscar, 'a', d.id), { sent: true });
  assert.equal(world.telegram.sent.length, 1);
  world.telegram.chats['@canalofertas'].member = { status: 'left' };
  const after = await reverifyDestination(env, deps, alice, 'a', d.id);
  assert.equal(after.enabled, 0); assert.equal(after.verified_at, null);
  await reject(updateDestination(env.DB, alice, 'a', d.id, { enabled: true }), 'DESTINATION_NOT_VERIFIED');
  assert.equal((await listDestinations(env.DB, oscar, 'a')).length, 1);
});
test('excluir conexão do Telegram desabilita destinos', async () => {
  const { env, deps, alice } = makeCtx();
  await saveConnection(env, deps, alice, 'a', 'telegram', tg);
  const d = await addDestination(env, deps, alice, 'a', { channel: 'telegram', chat: '@canalofertas' });
  await updateDestination(env.DB, alice, 'a', d.id, { enabled: true });
  await deleteConnection(env, alice, 'a', 'telegram');
  assert.equal(count(env.DB, 'destinations', 'enabled=1'), 0); assert.equal(count(env.DB, 'connections'), 0);
  await reject(deleteConnection(env, alice, 'a', 'telegram'), 'NOT_FOUND');
});

test('trocar token invalida autorização dos destinos até reverificação explícita', async () => {
  const { env, deps, alice } = makeCtx();
  await saveConnection(env, deps, alice, 'a', 'telegram', tg);
  const d = await addDestination(env, deps, alice, 'a', { channel: 'telegram', chat: '@canalofertas' });
  await updateDestination(env.DB, alice, 'a', d.id, { enabled: true });
  await saveConnection(env, deps, alice, 'a', 'telegram', tg);
  const after = (await listDestinations(env.DB, alice, 'a'))[0];
  assert.equal(after.enabled, 0);
  assert.equal(after.verified_at, null);
  await reject(updateDestination(env.DB, alice, 'a', d.id, { enabled: true }), 'DESTINATION_NOT_VERIFIED');
  await reverifyDestination(env, deps, alice, 'a', d.id);
  assert.equal((await updateDestination(env.DB, alice, 'a', d.id, { enabled: true })).enabled, 1);
});

test('reverificação não grava após revogação concorrente do proprietário', async () => {
  const { env, deps, alice, advance } = makeCtx();
  await saveConnection(env, deps, alice, 'a', 'telegram', tg);
  const d = await addDestination(env, deps, alice, 'a', { channel: 'telegram', chat: '@canalofertas' });
  const before = count(env.DB, 'audit_events');
  advance(60_000);
  const batch = env.DB.batch;
  env.DB.batch = async (statements) => {
    env.DB.raw.exec("UPDATE memberships SET role='viewer' WHERE user_id='alice' AND organization_id='a'");
    return batch(statements);
  };
  await reverifyDestination(env, deps, alice, 'a', d.id);
  assert.equal(count(env.DB, 'audit_events'), before);
  assert.equal(env.DB.raw.prepare('SELECT verified_at FROM destinations WHERE id=?').get(d.id).verified_at, d.verified_at);
});

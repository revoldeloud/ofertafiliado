import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCampaign, listCampaigns, updateCampaign, pauseCampaign, resumeCampaign, activateCampaign } from '../src/campaigns.mjs';
import { makeCtx, count, reject } from './helpers.mjs';

const input = { name: 'Casa', niche: 'cozinha', marketplace: 'shopee', keywords: 'panela' };
test('cria rascunho e registra auditoria sem dados falsos', async () => {
  const { db, alice } = makeCtx();
  const c = await createCampaign(db, alice, 'a', input);
  assert.equal(c.status, 'draft'); assert.equal(c.interval_minutes, 60); assert.equal(c.auto_approve, 0);
  assert.equal(c.ranking_mode, 'best_deal');
  assert.equal((await listCampaigns(db, alice, 'a')).length, 1);
  assert.equal(count(db, 'audit_events'), 1);
});
test('isola organizações mesmo com ID de campanha conhecido', async () => {
  const { db, alice, bob } = makeCtx();
  const c = await createCampaign(db, alice, 'a', input);
  assert.deepEqual(await listCampaigns(db, bob, 'b'), []);
  await reject(listCampaigns(db, bob, 'a'), 'NOT_FOUND');
  await reject(updateCampaign(db, bob, 'b', c.id, input), 'NOT_FOUND');
  await reject(pauseCampaign(db, bob, 'b', c.id), 'NOT_FOUND');
  assert.equal(count(db, 'audit_events'), 1);
});
test('exige identidade e restringe gravação por papel', async () => {
  const { db, viewer } = makeCtx();
  await reject(listCampaigns(db, null, 'a'), 'UNAUTHORIZED');
  await reject(createCampaign(db, viewer, 'a', input), 'FORBIDDEN');
  assert.deepEqual(await listCampaigns(db, viewer, 'a'), []);
});
test('valida entrada (nome, marketplace, intervalo, preços, priorização e destino alheio)', async () => {
  const { db, alice } = makeCtx();
  for (const bad of [{ ...input, name: ' ' }, { ...input, marketplace: 'fake' }, { ...input, interval_minutes: -1 }, { ...input, interval_minutes: 1.5 }, { ...input, min_price: 10, max_price: 5 }, { ...input, auto_approve: 'sim' }, { ...input, min_price: -1 }, { ...input, ranking_mode: 'cheapish' }]) await reject(createCampaign(db, alice, 'a', bad), 'INVALID_CAMPAIGN');
  db.raw.exec("INSERT INTO destinations(id,organization_id,channel,external_id) VALUES('dB','b','telegram','x')");
  await reject(createCampaign(db, alice, 'a', { ...input, destination_id: 'dB' }), 'INVALID_DESTINATION');
});
test('aceita intervalos sem limites comerciais na criação e edição', async () => {
  const { db, alice } = makeCtx();
  for (const interval of [0, 1, 5, 1441, 10080]) {
    const c = await createCampaign(db, alice, 'a', { ...input, interval_minutes: interval });
    assert.equal(c.interval_minutes, interval);
    const updated = await updateCampaign(db, alice, 'a', c.id, { ...input, interval_minutes: 0 });
    assert.equal(updated.interval_minutes, 0);
  }
});
test('salva e edita a priorização da campanha com valor permitido', async () => {
  const { db, alice } = makeCtx();
  const c=await createCampaign(db,alice,'a',{...input,ranking_mode:'lowest_price'});
  assert.equal(c.ranking_mode,'lowest_price');
  const updated=await updateCampaign(db,alice,'a',c.id,{...input,ranking_mode:'best_deal'});
  assert.equal(updated.ranking_mode,'best_deal');
});
test('edita, pausa e retoma somente como rascunho, com auditoria', async () => {
  const { db, alice, bob } = makeCtx();
  const c = await createCampaign(db, alice, 'a', input);
  assert.equal((await updateCampaign(db, alice, 'a', c.id, { ...input, name: 'Casa nova' })).name, 'Casa nova');
  assert.equal((await pauseCampaign(db, alice, 'a', c.id)).status, 'paused');
  await pauseCampaign(db, alice, 'a', c.id);
  await reject(resumeCampaign(db, bob, 'b', c.id), 'NOT_FOUND');
  assert.equal((await resumeCampaign(db, alice, 'a', c.id)).status, 'draft');
  assert.equal(count(db, 'audit_events'), 4);
});
test('auto-aprovação só pelo dono', async () => {
  const { db, alice, oscar } = makeCtx();
  await reject(createCampaign(db, oscar, 'a', { ...input, auto_approve: true }), 'FORBIDDEN');
  assert.equal((await createCampaign(db, alice, 'a', { ...input, auto_approve: true })).auto_approve, 1);
});
test('falha na auditoria reverte a criação', async () => {
  const { db, alice } = makeCtx();
  db.raw.exec('DROP TABLE audit_events');
  await assert.rejects(createCampaign(db, alice, 'a', input));
  assert.equal(count(db, 'campaigns'), 0);
});
test('revogação entre checagem e gravação impede criação e auditoria', async () => {
  const { db, alice } = makeCtx();
  const batch = db.batch;
  db.batch = async (s) => { db.raw.exec("UPDATE memberships SET role='viewer' WHERE user_id='alice' AND organization_id='a'"); return batch(s); };
  await reject(createCampaign(db, alice, 'a', input), 'FORBIDDEN');
  assert.equal(count(db, 'campaigns'), 0); assert.equal(count(db, 'audit_events'), 0);
});
test('ativação exige destino habilitado e Shopee verificada; edição devolve ao rascunho', async () => {
  const { db, alice } = makeCtx();
  const c = await createCampaign(db, alice, 'a', input);
  await reject(activateCampaign(db, alice, 'a', c.id), 'DESTINATION_NOT_READY');
  db.raw.exec("INSERT INTO destinations(id,organization_id,channel,external_id,verified_at,enabled) VALUES('d1','a','telegram','-100123',datetime('now'),1)");
  const c2 = await createCampaign(db, alice, 'a', { ...input, destination_id: 'd1' });
  await reject(activateCampaign(db, alice, 'a', c2.id), 'CONNECTION_NOT_READY');
  db.raw.exec("INSERT INTO connections(id,organization_id,provider,status) VALUES('k','a','shopee','verified')");
  assert.equal((await activateCampaign(db, alice, 'a', c2.id)).status, 'active');
  await reject(activateCampaign(db, alice, 'a', c2.id), 'INVALID_STATE');
  assert.equal((await updateCampaign(db, alice, 'a', c2.id, { ...input, destination_id: 'd1', name: 'Outra' })).status, 'draft');
  const ml = await createCampaign(db, alice, 'a', { ...input, marketplace: 'mercado_livre', destination_id: 'd1' });
  await reject(activateCampaign(db, alice, 'a', ml.id), 'CONNECTION_NOT_READY');
});


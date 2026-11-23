import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSearchMonitor, deleteSearchMonitor, listSearchMonitorEvents, listSearchMonitors, queueSearchMonitorEvent, runSearchMonitors, setSearchMonitorStatus } from '../src/search-monitors.mjs';
import { makeCtx, setup, count, node, reject } from './helpers.mjs';

test('monitor registra produtos novos e quedas observadas sem enfileirar publicações', async () => {
  const c = makeCtx();
  await setup(c, { offers: 1 });
  const monitor = await createSearchMonitor(c.env, c.alice, 'a', { marketplace: 'shopee', keyword: 'panela', interval_minutes: 60 }, c.deps.now());
  assert.deepEqual(await runSearchMonitors(c.env, c.deps), []);
  c.advance(60 * 60_000);
  c.world.shopee.nodes = [node(501, { productName: 'Panela inox', priceMin: '100' }), node(502, { productName: 'Panela elétrica', priceMin: '200' })];
  assert.deepEqual(await runSearchMonitors(c.env, c.deps), [{ status: 'ok', count: 2 }]);
  assert.equal(count(c.db, 'search_monitor_events', "event_type='new_offer'"), 2);
  assert.equal(count(c.db, 'publication_jobs'), 0);
  c.advance(60 * 60_000);
  c.world.shopee.nodes = [node(501, { productName: 'Panela inox', priceMin: '80' }), node(502, { productName: 'Panela elétrica', priceMin: '200' }), node(503, { productName: 'Panela pequena', priceMin: '30' })];
  assert.deepEqual(await runSearchMonitors(c.env, c.deps), [{ status: 'ok', count: 3 }]);
  const events = await listSearchMonitorEvents(c.db, c.alice, 'a', monitor.id);
  assert.equal(events.items.length, 4);
  assert.ok(events.items.some(e => e.event_type === 'price_drop' && e.previous_price_amount === 100 && e.new_price_amount === 80));
  assert.equal(count(c.db, 'publication_jobs'), 0);
});

test('evento do radar reconsulta a fonte e só entra em aprovação com preço confirmado', async () => {
  const c = makeCtx();
  const s = await setup(c, { offers: 1, activate: true });
  const monitor = await createSearchMonitor(c.env, c.alice, 'a', { marketplace: 'shopee', keyword: 'panela' }, c.deps.now());
  c.advance(60 * 60_000);
  c.world.shopee.nodes = [node(501, { productName: 'Panela inox', priceMin: '100' })];
  await runSearchMonitors(c.env, c.deps);
  const event = (await listSearchMonitorEvents(c.db, c.alice, 'a', monitor.id)).items[0];
  const queued = await queueSearchMonitorEvent(c.env, c.deps, c.alice, 'a', monitor.id, event.id, { campaign_id: s.campaign.id, destination_id: s.destination.id });
  assert.equal(queued.status, 'pending_approval');
  assert.equal(queued.offer_price, 100);

  const newer = await import('../src/offers.mjs');
  c.world.shopee.nodes = [node(501, { productName: 'Panela inox', priceMin: '80' })];
  await newer.searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'shopee', keywords: 'panela' });
  await reject(queueSearchMonitorEvent(c.env, c.deps, c.alice, 'a', monitor.id, event.id, { campaign_id: s.campaign.id, destination_id: s.destination.id }), 'OFFER_CHANGED_SINCE_EVENT');
});

test('monitor é isolado por organização, respeita viewer e permite pausar/remover', async () => {
  const c = makeCtx();
  await setup(c, { offers: 1 });
  const monitor = await createSearchMonitor(c.env, c.alice, 'a', { marketplace: 'shopee', keyword: 'panela' }, c.deps.now());
  await reject(listSearchMonitorEvents(c.db, c.bob, 'b', monitor.id), 'NOT_FOUND');
  await reject(setSearchMonitorStatus(c.db, c.viewer, 'a', monitor.id, 'paused'), 'FORBIDDEN');
  assert.deepEqual(await setSearchMonitorStatus(c.db, c.alice, 'a', monitor.id, 'paused', c.deps.now()), { id: monitor.id, status: 'paused' });
  assert.equal((await listSearchMonitors(c.db, c.alice, 'a')).items[0].status, 'paused');
  assert.deepEqual(await deleteSearchMonitor(c.db, c.alice, 'a', monitor.id), { id: monitor.id, deleted: true });
  assert.equal(count(c.db, 'search_monitors'), 0);
});

test('monitor exige conexão verificada, intervalo mínimo e termo individual', async () => {
  const c = makeCtx();
  await reject(createSearchMonitor(c.env, c.alice, 'a', { marketplace: 'shopee', keyword: 'ssd' }), 'CONNECTION_NOT_VERIFIED');
  await setup(c, { offers: 1 });
  await reject(createSearchMonitor(c.env, c.alice, 'a', { marketplace: 'shopee', keyword: 'ssd', interval_minutes: 15 }), 'INVALID_QUERY');
  await reject(createSearchMonitor(c.env, c.alice, 'a', { marketplace: 'shopee', keyword: 'ssd, monitor' }), 'INVALID_QUERY');
  const monitor = await createSearchMonitor(c.env, c.alice, 'a', { marketplace: 'shopee', keyword: 'ssd' }, c.deps.now());
  c.advance(60 * 60_000);
  c.world.shopee.status = 503;
  assert.deepEqual(await runSearchMonitors(c.env, c.deps), [{ status: 'failed', error: 'PROVIDER_FAILURE' }]);
  const row = (await listSearchMonitors(c.db, c.alice, 'a')).items[0];
  assert.equal(row.last_run_status, 'failed');
  assert.equal(row.last_run_error, 'PROVIDER_FAILURE');
  assert.ok(row.next_run_at);
  void monitor;
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createJob, approveJob, cancelJob, listJobs, retryJob } from '../src/publications.mjs';
import { pauseCampaign } from '../src/campaigns.mjs';
import { makeCtx, setup, count, reject, node } from './helpers.mjs';

const payload = (s, i = 0) => ({ campaign_id: s.campaign.id, destination_id: s.destination.id, offer_id: s.offers[i].id });

test('deduplicação é atômica também entre campanhas diferentes', async () => {
  const c = makeCtx(), s = await setup(c);
  const { createCampaign } = await import('../src/campaigns.mjs');
  const other = await createCampaign(c.db, c.alice, 'a', { name: 'Outra', niche: 'casa', marketplace: 'shopee', keywords: 'panela' });
  const results = await Promise.allSettled([
    createJob(c.env, c.deps, c.alice, 'a', payload(s)),
    createJob(c.env, c.deps, c.alice, 'a', { ...payload(s), campaign_id: other.id }),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(results.find((r) => r.status === 'rejected').reason.code, 'DUPLICATE');
  assert.equal(count(c.db, 'publication_jobs'), 1);
  assert.equal(count(c.db, 'audit_events', "action='publication.queued'"), 1);
});
test('cria job pendente com novo modelo: preço, link de afiliado e #publicidade', async () => {
  const c = makeCtx(), s = await setup(c);
  const job = await createJob(c.env, c.deps, c.alice, 'a', payload(s));
  assert.equal(job.status, 'pending_approval');
  assert.match(job.message_text, /🔥 <b>Por:<\/b> <b>R\$ 29,90<\/b>/);
  assert.match(job.message_text, /https:\/\/s\.shopee\.com\.br\/link/); assert.match(job.message_text, /#publicidade/);
  assert.doesNotMatch(job.message_text, /<s>|Cupom:/);
  assert.ok(job.image_url.startsWith('https://down-br.img.susercontent.com/'));
  assert.equal(count(c.db, 'audit_events', "action='publication.queued'"), 1);
});
test('bloqueios: link não verificado, oferta velha, destino desabilitado, campanha pausada', async () => {
  const c = makeCtx(), s = await setup(c, { offers: 3 });
  c.db.raw.exec(`UPDATE offers SET affiliate_link_status='unverified',affiliate_url=NULL WHERE id='${s.offers[0].id}'`);
  await reject(createJob(c.env, c.deps, c.alice, 'a', payload(s, 0)), 'LINK_NOT_VERIFIED');
  c.db.raw.exec(`UPDATE offers SET affiliate_url='http://s.shopee.com.br/x' WHERE id='${s.offers[1].id}'`);
  await reject(createJob(c.env, c.deps, c.alice, 'a', payload(s, 1)), 'LINK_NOT_VERIFIED');
  c.advance(25 * 3600_000);
  await reject(createJob(c.env, c.deps, c.alice, 'a', payload(s, 2)), 'OFFER_STALE');
  c.advance(-25 * 3600_000);
  c.db.raw.exec('UPDATE destinations SET enabled=0');
  await reject(createJob(c.env, c.deps, c.alice, 'a', payload(s, 2)), 'DESTINATION_DISABLED');
  c.db.raw.exec('UPDATE destinations SET enabled=1');
  await pauseCampaign(c.db, c.alice, 'a', s.campaign.id);
  await reject(createJob(c.env, c.deps, c.alice, 'a', payload(s, 2)), 'CAMPAIGN_PAUSED');
  assert.equal(count(c.db, 'publication_jobs'), 0);
});
test('deduplicação por destino+oferta; cancelado libera; idempotência impede corrida', async () => {
  const c = makeCtx(), s = await setup(c);
  const j = await createJob(c.env, c.deps, c.alice, 'a', payload(s));
  await reject(createJob(c.env, c.deps, c.alice, 'a', payload(s)), 'DUPLICATE');
  await cancelJob(c.db, c.alice, 'a', j.id);
  await createJob(c.env, c.deps, c.alice, 'a', payload(s));
  assert.equal(count(c.db, 'publication_jobs'), 2);
  // corrida: dois criadores leem o mesmo estado; o segundo bate na chave única mesmo sem ver o primeiro
  const c2 = makeCtx(), s2 = await setup(c2);
  const p1 = createJob(c2.env, c2.deps, c2.alice, 'a', payload(s2)), p2 = createJob(c2.env, c2.deps, c2.alice, 'a', payload(s2));
  const res = await Promise.allSettled([p1, p2]);
  assert.equal(res.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(res.find((r) => r.status === 'rejected').reason.code, 'DUPLICATE');
  assert.equal(count(c2.db, 'publication_jobs'), 1);
});
test('isolamento de tenant e papéis em todas as operações de fila', async () => {
  const c = makeCtx(), s = await setup(c);
  await reject(createJob(c.env, c.deps, c.bob, 'a', payload(s)), 'NOT_FOUND');
  await reject(createJob(c.env, c.deps, c.viewer, 'a', payload(s)), 'FORBIDDEN');
  c.db.raw.exec("INSERT INTO campaigns(id,organization_id,name,marketplace,niche,keywords) VALUES('cb','b','B','shopee','x','y')");
  await reject(createJob(c.env, c.deps, c.alice, 'a', { ...payload(s), campaign_id: 'cb' }), 'NOT_FOUND');
  const j = await createJob(c.env, c.deps, c.alice, 'a', payload(s));
  await reject(approveJob(c.db, c.bob, 'b', j.id, c.deps.now()), 'NOT_FOUND');
  await reject(approveJob(c.db, c.viewer, 'a', j.id, c.deps.now()), 'FORBIDDEN');
  await reject(cancelJob(c.db, c.bob, 'b', j.id), 'NOT_FOUND');
  assert.deepEqual(await listJobs(c.db, c.bob, 'b'), []);
  assert.equal((await listJobs(c.db, c.viewer, 'a')).length, 1);
  await reject(listJobs(c.db, c.alice, 'a', 'x'), 'INVALID_FILTER');
});
test('aprovação: transição única, bloqueada com campanha pausada, auditada', async () => {
  const c = makeCtx(), s = await setup(c);
  const j = await createJob(c.env, c.deps, c.alice, 'a', payload(s));
  assert.equal((await approveJob(c.db, c.oscar, 'a', j.id, c.deps.now())).status, 'approved');
  await reject(approveJob(c.db, c.alice, 'a', j.id, c.deps.now()), 'INVALID_STATE');
  const j2 = await createJob(c.env, c.deps, c.alice, 'a', payload(s, 1));
  await pauseCampaign(c.db, c.alice, 'a', s.campaign.id);
  await reject(approveJob(c.db, c.alice, 'a', j2.id, c.deps.now()), 'CAMPAIGN_PAUSED');
  assert.equal(count(c.db, 'audit_events', "action='publication.approved'"), 1);
});
test('pausa concorrente entre a checagem e a gravação impede criar o job', async () => {
  const c = makeCtx(), s = await setup(c);
  const batch = c.db.batch;
  c.db.batch = async (x) => { c.db.raw.exec("UPDATE campaigns SET status='paused'"); return batch(x); };
  await reject(createJob(c.env, c.deps, c.alice, 'a', payload(s)), 'CONFLICT');
  assert.equal(count(c.db, 'publication_jobs'), 0);
});
test('agendamento: datas inválidas ou muito distantes são recusadas', async () => {
  const c = makeCtx(), s = await setup(c);
  for (const when of ['ontem', 123, '2026-11-12T00:00:00Z', '2027-01-30T00:00:00Z']) await reject(createJob(c.env, c.deps, c.alice, 'a', { ...payload(s), scheduled_for: when }), when === '2026-11-12T00:00:00Z' || when === '2027-01-30T00:00:00Z' ? 'INVALID_SCHEDULE' : 'INVALID_SCHEDULE');
  const j = await createJob(c.env, c.deps, c.alice, 'a', { ...payload(s), scheduled_for: '2026-11-13T15:00:00Z' });
  assert.equal(j.scheduled_for, '2026-11-13 15:00:00');
});
test('retry só para jobs com falha; entrega incerta exige confirmação', async () => {
  const c = makeCtx(), s = await setup(c);
  const j = await createJob(c.env, c.deps, c.alice, 'a', payload(s));
  await reject(retryJob(c.db, c.alice, 'a', j.id, {}), 'INVALID_STATE');
  c.db.raw.exec("UPDATE publication_jobs SET status='failed',last_error='UNKNOWN_DELIVERY'");
  await reject(retryJob(c.db, c.alice, 'a', j.id, {}), 'CONFIRMATION_REQUIRED');
  assert.equal((await retryJob(c.db, c.alice, 'a', j.id, { confirm_duplicate_risk: true })).status, 'approved');
  c.db.raw.exec("UPDATE publication_jobs SET status='failed',last_error='OFFER_STALE'");
  await reject(retryJob(c.db, c.alice, 'a', j.id, {}), 'OFFER_STALE');
});


test('publicação congela o preço anterior comprovado sem rodapé de consulta', async () => {
  const c = makeCtx(), s = await setup(c);
  c.advance(60 * 60_000);
  c.world.shopee.nodes = [node(1, { priceMin: '19.90', priceMax: '99.90', priceDiscountRate: 10 })];
  const { searchOffers } = await import('../src/offers.mjs');
  const newData = await searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'shopee', keywords: 'panela' });
  assert.equal(newData.items[0].previous_price_amount, 29.9);
  assert.ok(newData.items[0].previous_price_observed_at, 'a origem temporal continua registrada no banco');
  const job = await createJob(c.env, c.deps, c.alice, 'a', payload(s));
  assert.match(job.message_text, /De \(monitorado\):<\/b> <s>R\$ 29,90<\/s>/);
  assert.match(job.message_text, /Por:<\/b> <b>R\$ 19,90<\/b>/);
  assert.doesNotMatch(job.message_text, /Consultado em|Preço anterior observado em|preço e disponibilidade podem mudar/);
  assert.ok(job.message_text.includes('\n'), 'Telegram recebe quebras de linha reais');
  assert.ok(!job.message_text.includes('\\n'), 'não envia sequências literais de barras e letras n');
});

test('produto sem preço anterior verificado só publica o preço atual, nunca o maior SKU', async () => {
  const c = makeCtx(), s = await setup(c);
  const job = await createJob(c.env, c.deps, c.alice, 'a', payload(s));
  assert.doesNotMatch(job.message_text, /De \(monitorado\)|<s>/);
  assert.match(job.message_text, /R\$ 29,90/);
});

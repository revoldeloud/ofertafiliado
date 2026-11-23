import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createJob, approveJob, retryJob } from '../src/publications.mjs';
import { dispatchJob, MAX_ATTEMPTS, classifyFailure } from '../src/dispatch.mjs';
import { recoverStuckJobs, dispatchDue } from '../src/scheduler.mjs';
import { pauseCampaign } from '../src/campaigns.mjs';
import { setPublishing } from '../src/org.mjs';
import { makeCtx, setup, count, TOKEN } from './helpers.mjs';

async function queued(c, s, i = 0, approve = true) {
  const j = await createJob(c.env, c.deps, c.alice, 'a', { campaign_id: s.campaign.id, destination_id: s.destination.id, offer_id: s.offers[i].id });
  if (approve) await approveJob(c.db, c.alice, 'a', j.id, c.deps.now());
  return j;
}
const row = (c, id) => c.db.raw.prepare('SELECT * FROM publication_jobs WHERE id=?').get(id);
const attempts = (c) => c.db.raw.prepare('SELECT status,error_code FROM publication_attempts ORDER BY rowid').all().map((r) => `${r.status}${r.error_code ? ':' + r.error_code : ''}`);

test('testes de destino e fila compartilham intervalo e quota', async () => {
  const c = makeCtx(), s = await setup(c), j = await queued(c, s);
  const { testDestination, updateDestination } = await import('../src/destinations.mjs');
  await updateDestination(c.db, c.alice, 'a', s.destination.id, { daily_limit: 1 });
  await testDestination(c.env, c.deps, c.alice, 'a', s.destination.id);
  assert.equal(await dispatchJob(c.env, c.deps, j.id), 'deferred');
  c.advance(3600_000);
  assert.equal(await dispatchJob(c.env, c.deps, j.id), 'deferred');
  assert.equal(c.world.telegram.sent.length, 1);
});

test('envio de job bloqueia teste; corrida teste/job não produz dois envios', async () => {
  const { testDestination } = await import('../src/destinations.mjs');
  const c = makeCtx(), s = await setup(c), j = await queued(c, s);
  assert.equal(await dispatchJob(c.env, c.deps, j.id), 'sent');
  await assert.rejects(testDestination(c.env, c.deps, c.alice, 'a', s.destination.id), (e) => e.code === 'DESTINATION_TEST_BLOCKED');
  assert.equal(c.world.telegram.sent.length, 1);
  const c2 = makeCtx(), s2 = await setup(c2), j2 = await queued(c2, s2);
  await Promise.allSettled([testDestination(c2.env, c2.deps, c2.alice, 'a', s2.destination.id), dispatchJob(c2.env, c2.deps, j2.id)]);
  assert.equal(c2.world.telegram.sent.length, 1);
});

test('envio com foto: mensagem aprovada é a enviada; registra tentativa, message_id e auditoria', async () => {
  const c = makeCtx(), s = await setup(c), j = await queued(c, s);
  assert.equal(await dispatchJob(c.env, c.deps, j.id), 'sent');
  const sent = c.world.telegram.sent[0];
  assert.equal(sent.method, 'sendPhoto'); assert.equal(sent.payload.caption, j.message_text); assert.equal(sent.payload.chat_id, '-1001234567890');
  const r = row(c, j.id); assert.equal(r.status, 'sent'); assert.equal(r.sent_at, '2026-11-13 12:00:00'); assert.equal(r.attempt_count, 1);
  assert.deepEqual(c.db.raw.prepare('SELECT status,provider_message_id m FROM publication_attempts').all().map((x) => ({ ...x })), [{ status: 'sent', m: '1001' }]);
  assert.equal(count(c.db, 'audit_events', "action='publication.sent'"), 1);
  assert.equal(await dispatchJob(c.env, c.deps, j.id), 'skipped'); // nunca reenvia job já enviado
  assert.equal(c.world.telegram.sent.length, 1);
});
test('imagem rejeitada pelo Telegram: cai para texto sem duplicar envio', async () => {
  const c = makeCtx(), s = await setup(c), j = await queued(c, s);
  c.world.telegram.queue.push({ status: 400, body: { ok: false, description: 'Bad Request: failed to get HTTP URL content' } });
  assert.equal(await dispatchJob(c.env, c.deps, j.id), 'sent');
  assert.deepEqual(c.world.telegram.sent.map((x) => x.method), ['sendMessage']);
});
test('429 com retry_after: reagenda, respeita a espera e conclui; excesso de tentativas falha', async () => {
  const c = makeCtx(), s = await setup(c), j = await queued(c, s);
  c.world.telegram.queue.push({ status: 429, body: { ok: false, parameters: { retry_after: 30 } } });
  assert.equal(await dispatchJob(c.env, c.deps, j.id), 'retry');
  assert.equal(row(c, j.id).next_attempt_at, '2026-11-13 12:00:31');
  assert.equal(await dispatchJob(c.env, c.deps, j.id), 'deferred'); assert.equal(c.world.telegram.sent.length, 0);
  c.advance(31_000); assert.equal(await dispatchJob(c.env, c.deps, j.id), 'sent');
  assert.deepEqual(attempts(c), ['retry:RATE_LIMITED', 'sent']);
  const c2 = makeCtx(), s2 = await setup(c2), j2 = await queued(c2, s2);
  for (let i = 0; i < MAX_ATTEMPTS; i++) { c2.world.telegram.queue.push({ status: 429, body: { ok: false } }); await dispatchJob(c2.env, c2.deps, j2.id); c2.advance(3_600_000); }
  assert.equal(row(c2, j2.id).status, 'failed'); assert.equal(row(c2, j2.id).last_error, 'RATE_LIMITED'); assert.equal(c2.world.telegram.sent.length, 0);
});
test('401 falha o job e bloqueia a conexão; próximos jobs não são enviados', async () => {
  const c = makeCtx(), s = await setup(c, { offers: 3 }), j = await queued(c, s, 0), j2 = await queued(c, s, 1);
  c.world.telegram.queue.push({ status: 401, body: { ok: false } });
  assert.equal(await dispatchJob(c.env, c.deps, j.id), 'failed');
  assert.equal(c.db.raw.prepare("SELECT status s FROM connections WHERE provider='telegram'").get().s, 'error');
  c.advance(3_600_000); assert.equal(await dispatchJob(c.env, c.deps, j2.id), 'blocked');
  assert.equal(row(c, j2.id).status, 'approved'); assert.equal(c.world.telegram.sent.length, 0);
});
test('destino rejeitado (bot removido): falha e desabilita o destino', async () => {
  const c = makeCtx(), s = await setup(c), j = await queued(c, s);
  c.world.telegram.queue.push({ status: 403, body: { ok: false, description: 'Forbidden: bot was kicked' } });
  assert.equal(await dispatchJob(c.env, c.deps, j.id), 'failed');
  assert.equal(c.db.raw.prepare('SELECT enabled e FROM destinations').get().e, 0);
  assert.equal(row(c, j.id).last_error, 'DESTINATION_REJECTED');
});
test('erro de rede/5xx = entrega incerta: não reenvia sozinho; retry exige confirmação', async () => {
  for (const fault of ['network', { status: 502, body: { ok: false } }]) {
    const c = makeCtx(), s = await setup(c), j = await queued(c, s);
    c.world.telegram.queue.push(fault);
    assert.equal(await dispatchJob(c.env, c.deps, j.id), 'failed');
    assert.equal(row(c, j.id).last_error, 'UNKNOWN_DELIVERY');
    c.advance(3_600_000); assert.equal((await dispatchDue(c.env, c.deps)).length, 0); assert.equal(c.world.telegram.sent.length, 0);
    await retryJob(c.db, c.alice, 'a', j.id, { confirm_duplicate_risk: true });
    assert.equal(await dispatchJob(c.env, c.deps, j.id), 'sent');
  }
});
test('rejeições de validação do WhatsApp são confirmadas como pré-envio; rede segue incerta', () => {
  const invalidImage = classifyFailure({ code: 'INVALID_IMAGE_URL' }, true);
  assert.deepEqual(invalidImage, { code: 'INVALID_IMAGE_URL', retryable: false, definite: true });
  const disconnected = classifyFailure({ code: 'WHATSAPP_DISCONNECTED' }, true);
  assert.equal(disconnected.definite, true);
  assert.deepEqual(classifyFailure(new Error('timeout'), true), { code: 'UNKNOWN_DELIVERY', retryable: false, definite: false });
});
test('dois executores simultâneos: exatamente um envio (claim atômico)', async () => {
  const c = makeCtx(), s = await setup(c), j = await queued(c, s);
  const out = await Promise.all([dispatchJob(c.env, c.deps, j.id), dispatchJob(c.env, c.deps, j.id), dispatchJob(c.env, c.deps, j.id)]);
  assert.equal(out.filter((x) => x === 'sent').length, 1); assert.equal(c.world.telegram.sent.length, 1);
});
test('limite de frequência por destino: intervalo mínimo e teto diário', async () => {
  const c = makeCtx(), s = await setup(c, { offers: 3 });
  const [j1, j2, j3] = [await queued(c, s, 0), await queued(c, s, 1), await queued(c, s, 2)];
  assert.equal(await dispatchJob(c.env, c.deps, j1.id), 'sent');
  assert.equal(await dispatchJob(c.env, c.deps, j2.id), 'deferred'); assert.equal(row(c, j2.id).next_attempt_at, '2026-11-13 12:15:00');
  c.advance(15 * 60_000); assert.equal(await dispatchJob(c.env, c.deps, j2.id), 'sent');
  c.db.raw.exec('UPDATE destinations SET daily_limit=2'); c.advance(20 * 60_000);
  assert.equal(await dispatchJob(c.env, c.deps, j3.id), 'deferred'); assert.equal(c.world.telegram.sent.length, 2);
  c.advance(24 * 3_600_000); assert.equal(await dispatchJob(c.env, c.deps, j3.id), 'failed'); // oferta velha demais
  assert.equal(row(c, j3.id).last_error, 'OFFER_STALE');
});
test('kill switch da organização e campanha pausada impedem envio de jobs já aprovados', async () => {
  const c = makeCtx(), s = await setup(c, { offers: 2 }), j = await queued(c, s, 0), j2 = await queued(c, s, 1);
  await setPublishing(c.db, c.oscar, 'a', false);
  assert.equal(await dispatchJob(c.env, c.deps, j.id), 'blocked'); assert.deepEqual(await dispatchDue(c.env, c.deps), []);
  await assert.rejects(setPublishing(c.db, c.oscar, 'a', true), (e) => e.code === 'FORBIDDEN'); // retomar é do dono
  await setPublishing(c.db, c.alice, 'a', true);
  await pauseCampaign(c.db, c.alice, 'a', s.campaign.id);
  assert.equal(await dispatchJob(c.env, c.deps, j2.id), 'blocked'); assert.equal(c.world.telegram.sent.length, 0);
});
test('agendamento futuro não envia antes da hora; recuperação de jobs presos marca entrega incerta', async () => {
  const c = makeCtx(), s = await setup(c);
  const j = await createJob(c.env, c.deps, c.alice, 'a', { campaign_id: s.campaign.id, destination_id: s.destination.id, offer_id: s.offers[0].id, scheduled_for: '2026-11-13T13:00:00Z' });
  await approveJob(c.db, c.alice, 'a', j.id, c.deps.now());
  assert.deepEqual(await dispatchDue(c.env, c.deps), []); c.advance(3_600_000); assert.deepEqual(await dispatchDue(c.env, c.deps), ['sent']);
  c.db.raw.exec("UPDATE publication_jobs SET status='running',claimed_at='2026-11-13 12:00:00'"); c.advance(11 * 60_000);
  await recoverStuckJobs(c.db, c.deps.now());
  assert.equal(row(c, j.id).status, 'failed'); assert.equal(row(c, j.id).last_error, 'UNKNOWN_DELIVERY');
  assert.equal(count(c.db, 'audit_events', "action='publication.delivery_unknown'"), 1);
});
test('o token do bot nunca aparece no banco em claro (jobs, tentativas, auditoria, conexões)', async () => {
  const c = makeCtx(), s = await setup(c), j = await queued(c, s);
  c.world.telegram.queue.push({ status: 403, body: { ok: false, description: TOKEN } });
  await dispatchJob(c.env, c.deps, j.id);
  const dump = JSON.stringify(['publication_jobs', 'publication_attempts', 'audit_events', 'connections', 'destinations'].map((t) => c.db.raw.prepare(`SELECT * FROM ${t}`).all()));
  assert.ok(!dump.includes(TOKEN) && !dump.includes('AAAAAAAA'));
});

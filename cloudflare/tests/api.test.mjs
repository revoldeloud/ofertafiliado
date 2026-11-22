import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../src/handler.mjs';
import { makeCtx, setup, TOKEN, SHOPEE, node } from './helpers.mjs';

const H = { 'x-requested-with': 'ofertafiliado', 'content-type': 'application/json' };
function api(c, email = 'alice@example.test') {
  const handler = createHandler(c.deps);
  const env = { ...c.env, ENVIRONMENT: 'development', DEV_AUTH_EMAIL: email };
  return async (method, path, body, headers = {}) => {
    const res = await handler.fetch(new Request('http://localhost:8787' + path, { method, headers: { ...H, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, body: await res.json(), headers: res.headers };
  };
}
test('sem identidade verificada: 401; /health é público', async () => {
  const c = makeCtx(); const h = createHandler(c.deps);
  const prod = { ...c.env };
  const r = await h.fetch(new Request('https://x.example/v1/me', { headers: { 'cf-access-jwt-assertion': 'a.b.c' } }), { ...prod, ACCESS_TEAM_DOMAIN: 'https://t.cloudflareaccess.com', ACCESS_AUD: 'x' });
  assert.equal(r.status, 401); // token malformado nunca é aceito
  const r2 = await h.fetch(new Request('https://x.example/v1/me'), prod);
  assert.equal(r2.status, 401);
  const r3 = await h.fetch(new Request('https://x.example/health'), prod);
  assert.equal(r3.status, 200);
  assert.equal((await h.fetch(new Request('https://x.example/qualquer'), prod)).status, 404);
});
test('CSRF: mutações exigem cabeçalho customizado, mesma origem e JSON', async () => {
  const c = makeCtx(); const call = api(c);
  const org = 'a';
  assert.equal((await call('POST', `/v1/orgs/${org}/publishing/pause`, undefined, { 'x-requested-with': '' })).body.code, 'CSRF_BLOCKED');
  assert.equal((await call('POST', `/v1/orgs/${org}/publishing/pause`, undefined, { origin: 'https://evil.example' })).body.code, 'CSRF_BLOCKED');
  assert.equal((await call('POST', `/v1/orgs/${org}/publishing/pause`, undefined, { 'sec-fetch-site': 'cross-site' })).body.code, 'CSRF_BLOCKED');
  assert.equal((await call('POST', `/v1/orgs/${org}/campaigns`, undefined, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await call('POST', `/v1/orgs/${org}/publishing/pause`, undefined, { origin: 'http://localhost:8787' })).status, 200);
});
test('rotas: /me, campanhas, isolamento entre organizações e formato de erro estável', async () => {
  const c = makeCtx(); const alice = api(c), bob = api(c, 'bob@example.test');
  const me = await alice('GET', '/v1/me'); assert.equal(me.body.user.email, 'alice@example.test'); assert.equal(me.body.memberships[0].organization_id, 'a');
  const created = await alice('POST', '/v1/orgs/a/campaigns', { name: 'Casa', niche: 'casa', marketplace: 'shopee', keywords: 'x' });
  assert.equal(created.status, 201);
  assert.equal((await bob('GET', '/v1/orgs/a/campaigns')).status, 404);
  assert.equal((await bob('GET', '/v1/orgs/b/campaigns')).body.items.length, 0);
  assert.equal((await bob('PATCH', `/v1/orgs/b/campaigns/${created.body.id}`, { name: 'xx', niche: 'yy', marketplace: 'shopee', keywords: 'SSD' })).status, 404);
  assert.deepEqual((await alice('POST', '/v1/orgs/a/campaigns', { name: '' })).body, { code: 'INVALID_CAMPAIGN' });
  assert.equal((await alice('GET', '/v1/orgs/a/nada')).status, 404);
  assert.equal((await alice('DELETE', '/v1/orgs/a/campaigns')).status, 405);
  assert.equal((await alice('GET', '/v1/me')).headers.get('cache-control'), 'no-store');
});
test('usuário não provisionado recebe 403 NOT_PROVISIONED', async () => {
  const c = makeCtx(); const r = await api(c, 'estranho@example.test')('GET', '/v1/me');
  assert.equal(r.status, 403); assert.equal(r.body.code, 'NOT_PROVISIONED');
});
test('fluxo completo pela API: conexões → destino → busca → campanha → fila → aprovar+enviar → auditoria', async () => {
  const c = makeCtx(); const call = api(c); c.world.shopee.nodes = [node(1), node(2)];
  assert.equal((await call('PUT', '/v1/orgs/a/connections/shopee', { app_id: SHOPEE.appId, secret: SHOPEE.secret })).body.status, 'verified');
  const tg = await call('PUT', '/v1/orgs/a/connections/telegram', { bot_token: TOKEN }); assert.equal(tg.body.status, 'verified');
  assert.ok(!JSON.stringify((await call('GET', '/v1/orgs/a/connections')).body).includes(TOKEN));
  const dest = (await call('POST', '/v1/orgs/a/destinations', { channel: 'telegram', chat: '@canalofertas' })).body;
  await call('PATCH', `/v1/orgs/a/destinations/${dest.id}`, { enabled: true });
  const search = await call('POST', '/v1/orgs/a/offers/search', { marketplace: 'shopee', niche: 'casa', keywords: 'panela' });
  assert.equal(search.body.items.length, 2);
  const cam = (await call('POST', '/v1/orgs/a/campaigns', { name: 'Casa', niche: 'casa', marketplace: 'shopee', keywords: 'panela', destination_id: dest.id })).body;
  assert.equal((await call('POST', `/v1/orgs/a/campaigns/${cam.id}/activate`)).body.status, 'active');
  const job = (await call('POST', '/v1/orgs/a/publications', { campaign_id: cam.id, destination_id: dest.id, offer_id: search.body.items[0].id })).body;
  assert.equal(job.status, 'pending_approval');
  const done = await call('POST', `/v1/orgs/a/publications/${job.id}/approve`, { send_now: true });
  assert.equal(done.body.dispatch, 'sent'); assert.equal(done.body.job.status, 'sent'); assert.equal(c.world.telegram.sent.length, 1);
  const ov = (await call('GET', '/v1/orgs/a/overview')).body;
  assert.equal(ov.jobs.sent, 1); assert.equal(ov.campaigns.active, 1); assert.equal(ov.sent_last_7d, 1);
  const audit = (await call('GET', '/v1/orgs/a/audit-events')).body.items.map((x) => x.action);
  for (const a of ['campaign.activated', 'publication.queued', 'publication.approved', 'publication.sent', 'destination.enabled']) assert.ok(audit.includes(a), a);
  assert.equal((await call('POST', '/v1/orgs/a/publishing/pause')).body.publishing_enabled, false);
});
test('convites e membros pela API; operador não vê membros', async () => {
  const c = makeCtx(); const alice = api(c), oscar = api(c, 'oscar@example.test');
  assert.equal((await oscar('GET', '/v1/orgs/a/members')).status, 403);
  const inv = await alice('POST', '/v1/orgs/a/invitations', { email: 'nova@example.test', role: 'viewer' }); assert.equal(inv.status, 201);
  assert.equal((await alice('GET', '/v1/orgs/a/members')).body.invitations.length, 1);
  assert.equal((await api(c, 'nova@example.test')('GET', '/v1/me')).body.memberships[0].role, 'viewer');
  assert.equal((await alice('DELETE', `/v1/orgs/a/invitations/${inv.body.id}`)).status, 404); // já aceito
});

test('dono revoga membro aceito; proprietário protegido e ex-membro perde acesso', async () => {
  const c = makeCtx(), alice = api(c), oscar = api(c, 'oscar@example.test');
  assert.equal((await oscar('DELETE', '/v1/orgs/a/members/viewer')).status, 403);
  assert.equal((await alice('DELETE', '/v1/orgs/b/members/bob')).status, 404);
  assert.equal((await alice('DELETE', '/v1/orgs/a/members/alice')).body.code, 'OWNER_PROTECTED');
  await alice('POST', '/v1/orgs/a/invitations', { email: 'oscar@example.test', role: 'operator' });
  assert.equal((await alice('DELETE', '/v1/orgs/a/members/oscar')).status, 200);
  assert.equal((await oscar('GET', '/v1/orgs/a/campaigns')).status, 404);
  assert.equal((await oscar('POST', '/v1/orgs/a/publishing/pause')).status, 404);
  assert.equal(c.db.raw.prepare("SELECT count(*) n FROM invitations WHERE email='oscar@example.test' AND accepted_at IS NULL").get().n, 0);
  assert.equal(c.db.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='membership.revoked'").get().n, 1);
});

test('revogação de membro é transacional se a auditoria falhar', async () => {
  const c = makeCtx(), alice = api(c);
  c.db.raw.exec('DROP TABLE audit_events');
  assert.equal((await alice('DELETE', '/v1/orgs/a/members/oscar')).status, 500);
  assert.equal(c.db.raw.prepare("SELECT role FROM memberships WHERE user_id='oscar' AND organization_id='a'").get().role, 'operator');
});
test('scheduled(): executa o agendador sem lançar exceções', async () => {
  const c = makeCtx(); const s = await setup(c, { activate: true, campaign: { auto_approve: true } });
  const waits = []; await createHandler(c.deps).scheduled({}, c.env, { waitUntil: (p) => waits.push(p) }); await Promise.all(waits);
  assert.equal(c.world.telegram.sent.length, 1); void s;
});

test('envio WhatsApp via API recusa JID sem destino autorizado ativo', async () => {
  const c=makeCtx(); const call=api(c);
  const r=await call('POST','/v1/orgs/a/whatsapp/send',{jid:'12345@g.us',text:'não autorizado'});
  assert.equal(r.status,403); assert.equal(r.body.code,'DESTINATION_NOT_AUTHORIZED');
});

test('pareamento por telefone exige dono e consentimento; envia número só ao Durable Object', async () => {
  const c = makeCtx(); const calls = [];
  c.env.WHATSAPP_SESSIONS = {
    idFromName: (name) => name,
    get: (id) => ({ fetch: async (url, init) => {
      calls.push({ id, url, body: init.body && JSON.parse(init.body) });
      return Response.json({ state: 'waiting_for_pairing_code', pairing_code: '1234-5678' });
    } }),
  };
  const alice = api(c), oscar = api(c, 'oscar@example.test');
  assert.equal((await oscar('POST', '/v1/orgs/a/whatsapp/pair', { phone_number: '+5511999999999', unofficial_risk_accepted: true })).status, 403);
  assert.equal((await alice('POST', '/v1/orgs/a/whatsapp/pair', { phone_number: '+5511999999999', unofficial_risk_accepted: false })).body.code, 'WHATSAPP_RISK_ACK_REQUIRED');
  assert.equal((await alice('POST', '/v1/orgs/a/whatsapp/pair', { phone_number: 'abc', unofficial_risk_accepted: true })).body.code, 'INVALID_PHONE_NUMBER');
  assert.equal(calls.length, 0);
  const result = await alice('POST', '/v1/orgs/a/whatsapp/pair', { phone_number: '+55 (11) 99999-9999', unofficial_risk_accepted: true });
  assert.equal(result.status, 200); assert.equal(result.body.pairing_code, '1234-5678');
  assert.deepEqual(calls[0].body, { phone_number: '5511999999999' });
  assert.equal(c.db.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='whatsapp.pairing_code.requested'").get().n, 1);
  assert.equal(c.db.raw.prepare("SELECT count(*) n FROM audit_events WHERE resource_id LIKE '%99999%'").get().n, 0);
});

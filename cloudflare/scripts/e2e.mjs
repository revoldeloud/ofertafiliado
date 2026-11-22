import { fileURLToPath } from 'node:url';
// E2E: Worker real no workerd + D1 local (SQLite do miniflare) + servidores simulados de Telegram/Shopee.
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('..', import.meta.url)), wr = path.join(root, 'node_modules/wrangler/bin/wrangler.js'), config = path.join(root, 'wrangler.e2e.jsonc');
const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'oferta-e2e-'));
const MOCK = 8799, API = 8788, BOT = '123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const world = { sent: [], calls: [], block: false };
const mock = http.createServer((req, res) => {
  let body = ''; req.on('data', (d) => (body += d)); req.on('end', async () => {
    const out = (s, o) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    const m = /^\/bot([^/]+)\/(\w+)$/.exec(req.url);
    if (m) {
      const p = JSON.parse(body || '{}'); world.calls.push(m[2]);
      if (m[1] !== BOT) return out(401, { ok: false });
      if (m[2] === 'getMe') return out(200, { ok: true, result: { id: 777 } });
      if (m[2] === 'getChat') return out(200, { ok: true, result: { id: -100123456, type: 'channel', title: 'Canal E2E' } });
      if (m[2] === 'getChatMember') return out(200, { ok: true, result: { status: 'administrator', can_post_messages: true } });
      if (m[2].startsWith('send')) { await new Promise((r) => setTimeout(r, 150)); world.sent.push(p); return out(200, { ok: true, result: { message_id: 500 + world.sent.length } }); }
    }
    if (req.url === '/graphql') {
      const auth = req.headers.authorization || '';
      if (!/^SHA256 Credential=app12345, Timestamp=\d+, Signature=[a-f0-9]{64}$/.test(auth)) return out(401, {});
      const nodes = [1, 2, 3].map((i) => ({ itemId: String(i), productName: `Panela E2E ${i}`, productLink: `https://shopee.com.br/p/${i}`, offerLink: `https://s.shopee.com.br/e2e${i}`, imageUrl: `https://down-br.img.susercontent.com/f${i}`, priceMin: '39.90', priceMax: '39.90', priceDiscountRate: 10 * i, ratingStar: '4.9', commissionRate: '0.1' }));
      return out(200, { data: { productOfferV2: { nodes, pageInfo: { hasNextPage: false } } } });
    }
    out(404, {});
  });
}).listen(MOCK);

const sh = (args) => execFileSync(process.execPath, [wr, ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } });
const sql = (q) => JSON.parse(sh(['d1', 'execute', 'DB', '--local', '--persist-to', persist, '--command', q, '--json']))[0].results;
let dev, log = '';
const stop = () => { try { if (dev?.pid) { if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(dev.pid), '/T', '/F'], { stdio: 'ignore' }); else dev.kill('SIGTERM'); } } catch {} mock.close();  };
process.on('exit', stop);
const call = async (method, p, body, h = {}) => {
  const r = await fetch(`http://localhost:${API}${p}`, { method, headers: { 'x-requested-with': 'ofertafiliado', 'content-type': 'application/json', ...h }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  try { return { status: r.status, body: JSON.parse(text) }; }
  catch { throw new Error(`Resposta não JSON em ${method} ${p} (HTTP ${r.status}): ${text.slice(0, 500)}\nLogs do Worker:\n${log.slice(-1800)}`); }
};
try {
  sh(['--config', config, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', persist]);
  const vars = { ENVIRONMENT: 'development', DEV_AUTH_EMAIL: 'owner@example.test', OWNER_EMAILS: 'owner@example.test', ENCRYPTION_KEY: Buffer.alloc(32, 5).toString('base64'), TELEGRAM_API_BASE: `http://127.0.0.1:${MOCK}`, SHOPEE_API_BASE: `http://127.0.0.1:${MOCK}/graphql` };
  dev = spawn(process.execPath, [wr, '--config', config, 'dev', '--local', '--port', String(API), '--persist-to', persist, '--test-scheduled', ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])], { cwd: root, stdio: 'pipe' });
  dev.stdout.on('data', (d) => (log += d)); dev.stderr.on('data', (d) => (log += d));
  for (let i = 0; i < 60 && !log.includes('Ready on'); i++) await new Promise((r) => setTimeout(r, 500));
  assert.ok(log.includes('Ready on'), 'wrangler dev não iniciou:\n' + log.slice(-800));

  assert.equal((await call('GET', '/health')).body.status, 'ok');
  assert.equal((await call('GET', '/v1/me')).status, 200); // provisiona dono (batch atômico no D1 real)
  const me = (await call('GET', '/v1/me')).body, org = me.memberships[0].organization_id;
  assert.equal(me.memberships.length, 1); assert.equal(me.memberships[0].role, 'owner');
  const o = `/v1/orgs/${org}`;
  assert.equal((await call('POST', `${o}/campaigns`, undefined, { 'x-requested-with': '' })).status, 403);
  assert.equal((await call('PUT', `${o}/connections/shopee`, { app_id: 'app12345', secret: 'segredo-super-secreto' })).body.status, 'verified');
  assert.equal((await call('PUT', `${o}/connections/telegram`, { bot_token: BOT })).body.status, 'verified');
  const enc = sql("SELECT encrypted_credentials e FROM connections WHERE provider='telegram'")[0].e;
  assert.ok(enc.startsWith('v1.') && !enc.includes(BOT));
  const dest = (await call('POST', `${o}/destinations`, { channel: 'telegram', chat: '@canale2e' })).body;
  assert.equal(dest.external_id, '-100123456');
  assert.equal((await call('PATCH', `${o}/destinations/${dest.id}`, { enabled: true, min_interval_minutes: 5 })).body.enabled, 1);
  const search = (await call('POST', `${o}/offers/search`, { marketplace: 'shopee', niche: 'casa', keywords: 'panela' })).body;
  assert.equal(search.items.length, 3); assert.equal(search.items[0].external_id, '3');
  const cam = (await call('POST', `${o}/campaigns`, { name: 'E2E', niche: 'casa', marketplace: 'shopee', keywords: 'panela', destination_id: dest.id })).body;
  assert.equal((await call('POST', `${o}/campaigns/${cam.id}/activate`)).body.status, 'active');

  // Corrida real: 6 aprovações+envio simultâneas do mesmo job → 1 aprovação, 1 envio.
  const job = (await call('POST', `${o}/publications`, { campaign_id: cam.id, destination_id: dest.id, offer_id: search.items[0].id })).body;
  const race = await Promise.all(Array.from({ length: 6 }, () => call('POST', `${o}/publications/${job.id}/approve`, { send_now: true })));
  assert.equal(race.filter((r) => r.status === 200).length, 1, JSON.stringify(race.map((r) => r.status)));
  assert.equal(world.sent.length, 1, 'envio duplicado!');
  const limitedTest = await call('POST', `${o}/destinations/${dest.id}/test`);
  assert.equal(limitedTest.status, 429);
  assert.equal(limitedTest.body.code, 'DESTINATION_TEST_BLOCKED');
  assert.equal(world.sent.length, 1, 'teste de destino contornou limite da fila');
  assert.equal(sql("SELECT status FROM publication_jobs")[0].status, 'sent');
  // changes() em batch no D1 real: cada ação auditada exatamente uma vez.
  const count = (a) => sql(`SELECT count(*) n FROM audit_events WHERE action='${a}'`)[0].n;
  for (const a of ['publication.approved', 'publication.sent', 'publication.queued', 'campaign.activated']) assert.equal(count(a), 1, a);
  assert.equal(sql('SELECT count(*) n FROM publication_attempts')[0].n, 1);

  // Pausa vence a fila: job aprovado não sai com o kill switch ligado.
  const job2 = (await call('POST', `${o}/publications`, { campaign_id: cam.id, destination_id: dest.id, offer_id: search.items[1].id })).body;
  await call('POST', `${o}/publications/${job2.id}/approve`);
  assert.equal((await call('POST', `${o}/publishing/pause`)).body.publishing_enabled, false);
  assert.equal((await call('POST', `${o}/destinations/${dest.id}/test`)).body.code, 'PUBLISHING_PAUSED');
  const sched = await fetch(`http://localhost:${API}/__scheduled?cron=*%2F5+*+*+*+*`);
  assert.equal(sched.status, 200); await new Promise((r) => setTimeout(r, 800));
  assert.equal(world.sent.length, 1);
  await call('POST', `${o}/publishing/resume`);
  await fetch(`http://localhost:${API}/__scheduled?cron=*%2F5+*+*+*+*`); await new Promise((r) => setTimeout(r, 1500));
  assert.equal(sql("SELECT status FROM publication_jobs WHERE id='" + job2.id + "'")[0].status, 'approved'); // aguarda o intervalo mínimo
  // intervalo mínimo (5 min) ainda não venceu → permanece aprovado, sem envio extra
  assert.equal(world.sent.length, 1);
  assert.ok(!log.includes(BOT), 'token vazou nos logs do Worker');
  console.log('E2E OK — workerd + D1 local:', { envios: world.sent.length, auditoria: sql('SELECT count(*) n FROM audit_events')[0].n });
} catch (e) { console.error('E2E FALHOU:', e.message); process.exitCode = 1; }
finally { stop(); process.exit(process.exitCode || 0); }

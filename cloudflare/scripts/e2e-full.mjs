import { fileURLToPath } from 'node:url';
// E2E integrado: Worker do frontend (assets + proxy) → service binding → Worker da API → D1 local.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const cf = fileURLToPath(new URL('..', import.meta.url)), fe = path.join(cf, '../frontend'), wr = path.join(cf, 'node_modules/wrangler/bin/wrangler.js');
const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'oferta-full-')), devVars = path.join(cf, '.dev.vars');
const originalVars = fs.existsSync(devVars) ? fs.readFileSync(devVars) : null;
fs.writeFileSync(devVars, ['ENVIRONMENT=development', 'DEV_AUTH_EMAIL=owner@example.test', 'OWNER_EMAILS=owner@example.test', `ENCRYPTION_KEY=${Buffer.alloc(32, 3).toString('base64')}`].join('\n'));
let dev; const stop = () => { try { if (dev?.pid) { if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(dev.pid), '/T', '/F'], { stdio: 'ignore' }); else dev.kill('SIGTERM'); } } catch {} try { if (originalVars !== null) fs.writeFileSync(devVars, originalVars); else fs.rmSync(devVars); } catch {}  };
process.on('exit', stop);
const PORT = 8790, base = `http://localhost:${PORT}`;
const call = (m, p, body, h = {}) => fetch(base + p, { method: m, headers: { 'x-requested-with': 'ofertafiliado', 'content-type': 'application/json', ...h }, body: body === undefined ? undefined : JSON.stringify(body) });
try {
  execFileSync(process.execPath, [wr, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', persist], { cwd: cf, stdio: 'pipe', env: { ...process.env, CI: '1' } });
  dev = spawn(process.execPath, [wr, 'dev', '-c', path.join(fe, 'wrangler.jsonc'), '-c', path.join(cf, 'wrangler.jsonc'), '--port', String(PORT), '--persist-to', persist], { cwd: fe, stdio: 'pipe' });
  let log = ''; dev.stdout.on('data', (d) => (log += d)); dev.stderr.on('data', (d) => (log += d));
  for (let i = 0; i < 80 && !log.includes('Ready on'); i++) await new Promise((r) => setTimeout(r, 500));
  assert.ok(log.includes('Ready on'), 'dev não iniciou:\n' + log.slice(-1200));

  const home = await fetch(base + '/');
  assert.equal(home.status, 200); assert.match(await home.text(), /<div id="root">/);
  assert.match(home.headers.get('content-security-policy'), /script-src 'self'/); assert.equal(home.headers.get('x-frame-options'), 'DENY');
  const js = await fetch(base + '/app.js'); assert.equal(js.status, 200); assert.ok((await js.text()).length > 100_000);
  const icon = await fetch(base + '/favicon.svg');
  assert.equal(icon.status, 200); assert.match(icon.headers.get('content-type'), /image\/svg\+xml/); assert.match(await icon.text(), /<svg/);
  const legacyIcon = await fetch(base + '/favicon.ico', { redirect: 'manual' });
  assert.equal(legacyIcon.status, 308); assert.equal(legacyIcon.headers.get('location'), '/favicon.svg');
  assert.equal((await fetch(base + '/health')).status, 200);

  const me = await call('GET', '/v1/me'); assert.equal(me.status, 200);
  assert.equal(me.headers.get('x-content-type-options'), 'nosniff'); assert.match(me.headers.get('content-security-policy'), /default-src 'self'/);
  const org = (await me.json()).memberships[0].organization_id;
  const bad = await call('POST', `/v1/orgs/${org}/campaigns`, { name: 'Casa', niche: 'casa', marketplace: 'shopee', keywords: '' }, { 'x-requested-with': '' });
  assert.equal(bad.status, 403);
  const evil = await call('POST', `/v1/orgs/${org}/campaigns`, { name: 'Casa', niche: 'casa', marketplace: 'shopee', keywords: '' }, { origin: 'https://evil.example' });
  assert.equal(evil.status, 403);
  const ok = await call('POST', `/v1/orgs/${org}/campaigns`, { name: 'Casa', niche: 'casa', marketplace: 'shopee', keywords: 'panela' }, { origin: base });
  assert.equal(ok.status, 201);
  const list = await (await call('GET', `/v1/orgs/${org}/campaigns`)).json(); assert.equal(list.items.length, 1);
  assert.equal((await call('GET', '/v1/orgs/outra/campaigns')).status, 404);
  assert.equal((await fetch(base + '/v1/me', { method: 'OPTIONS' })).status >= 400, true);
  const tpl = await (await call('GET',`/v1/orgs/${org}/message-template`)).json();
  assert.ok(tpl.body.includes('{preco_atual}'));
  assert.equal((await call('PUT',`/v1/orgs/${org}/message-template`,{body:tpl.body},{origin:base})).status,200);
  assert.equal((await call('GET',`/v1/orgs/outra/message-template`)).status,404);
  const deniedQr = await call('POST',`/v1/orgs/${org}/whatsapp/qr`,{},{origin:base}); assert.equal(deniedQr.status,400); assert.equal((await deniedQr.json()).code,'WHATSAPP_RISK_ACK_REQUIRED');
  assert.equal((await call('GET',`/v1/orgs/${org}/whatsapp/groups`)).status,424);
  console.log('E2E INTEGRADO OK — frontend + service binding + API + D1');
} catch (e) { console.error('E2E INTEGRADO FALHOU:', e.message); process.exitCode = 1; }
finally { stop(); process.exit(process.exitCode || 0); }


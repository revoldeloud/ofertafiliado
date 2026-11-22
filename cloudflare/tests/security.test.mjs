import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.name === 'node_modules' || e.name === '.wrangler' ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
test('nenhum segredo/token real no código-fonte do backend (varredura de padrões)', () => {
  const patterns = [/\b\d{8,10}:[A-Za-z0-9_-]{35}\b/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bsk-[A-Za-z0-9]{20,}\b/, /AKIA[0-9A-Z]{16}/];
  for (const f of walk(root).filter((f) => /\.(mjs|js|json|jsonc|sql|md)$/.test(f) && !path.relative(root, f).replaceAll('\\', '/').startsWith('tests/') && !path.relative(root, f).replaceAll('\\', '/').startsWith('scripts/e2e') && !f.includes('package-lock'))) {
    const text = fs.readFileSync(f, 'utf8'); for (const p of patterns) assert.ok(!p.test(text), `${f} contém padrão suspeito ${p}`);
  }
});
test('módulos do backend respeitam o limite de tamanho (≤ 260 linhas)', () => {
  for (const f of walk(path.join(root, 'src')).filter(f=>!f.endsWith('.wasm'))) assert.ok(fs.readFileSync(f, 'utf8').split('\n').length <= 260, `${f} excede 260 linhas`);
});
test('produção ignora overrides de URL de provedores; sem bypass de autenticação em wrangler.jsonc', async () => {
  const { providerBase } = await import('../src/deps.mjs');
  assert.equal(providerBase({ ENVIRONMENT: 'production', TELEGRAM_API_BASE: 'http://evil' }, 'TELEGRAM'), 'https://api.telegram.org');
  assert.equal(providerBase({ TELEGRAM_API_BASE: 'http://evil' }, 'TELEGRAM'), 'https://api.telegram.org');
  const cfg = fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8');
  assert.ok(!/DEV_AUTH_EMAIL/.test(cfg) && /"ENVIRONMENT": "production"/.test(cfg) && /"workers_dev": false/.test(cfg));
});

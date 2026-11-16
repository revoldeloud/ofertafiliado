import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const npm = process.env.npm_execpath;
if (!npm) throw new Error('Execute com npm run verify');
const steps = [
  ['cloudflare', 'run', 'check'], ['cloudflare', 'test'],
  ['frontend', 'run', 'build'], ['frontend', 'test'],
  ['cloudflare', 'run', 'test:e2e'], ['cloudflare', 'run', 'test:e2e:full'],
  ['cloudflare', 'audit', '--omit=dev'], ['frontend', 'audit', '--omit=dev'],
];
for (const [directory, ...args] of steps) {
  console.log(`\nVerificando ${directory}: ${args.join(' ')}`);
  const result = spawnSync(process.execPath, [npm, '--prefix', directory, ...args], { cwd: root, stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log('Verificação local concluída; integrações reais exigem homologação.');

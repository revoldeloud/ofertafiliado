import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
for (const [cli, args] of [
  ['typescript/bin/tsc', ['--noEmit']],
  ['esbuild/bin/esbuild', ['src/main.tsx', '--bundle', '--minify', '--jsx=automatic', '--define:process.env.NODE_ENV="production"', '--outfile=dist/app.js']],
  ['tailwindcss/lib/cli.js', ['-i', 'styles.css', '-o', 'dist/app.css', '--minify']],
]) {
  // esbuild's package entry is a native binary; use its JavaScript API below.
  if (cli.startsWith('esbuild/')) {
    const { buildSync } = await import('esbuild');
    buildSync({ absWorkingDir: root, entryPoints: ['src/main.tsx'], bundle: true, minify: true, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, outfile: 'dist/app.js' });
  } else execFileSync(process.execPath, [fileURLToPath(new URL(`node_modules/${cli}`, import.meta.url)), ...args], { cwd: root, stdio: 'inherit' });
}
let template = readFileSync(new URL('worker.template.js', import.meta.url), 'utf8');
for (const [marker, filename] of [['__APP_HTML__', 'index.html'], ['__APP_JS__', 'dist/app.js'], ['__APP_CSS__', 'dist/app.css'], ['__APP_ICON__', 'favicon.svg']]) {
  template = template.replace(marker, () => JSON.stringify(readFileSync(new URL(filename, import.meta.url), 'utf8')));
}
writeFileSync(new URL('worker.js', import.meta.url), template);
console.log('Worker built successfully');

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = resolve(root, 'node_modules/@oxidezap/baileyrs/lib/Utils/optional-peer.js');
const source = await readFile(target, 'utf8');
const original = `const effectiveLoader = loader ??
        (typeof globalThis.process
            ?.getBuiltinModule === 'function'
            ? nodePeerLoader(import.meta.url)
            : undefined);`;
const portable = `const effectiveLoader = loader ??
        (typeof import.meta.url === 'string' && typeof globalThis.process
            ?.getBuiltinModule === 'function'
            ? nodePeerLoader(import.meta.url)
            : undefined);`;
if (source.includes(portable)) process.exit(0);
if (!source.includes(original)) throw new Error('@oxidezap/baileyrs optional-peer loader changed; review the Cloudflare compatibility patch.');
await writeFile(target, source.replace(original, portable));

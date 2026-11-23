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
if (!source.includes(portable)) {
  if (!source.includes(original)) throw new Error('@oxidezap/baileyrs optional-peer loader changed; review the Cloudflare compatibility patch.');
  await writeFile(target, source.replace(original, portable));
}

// Expose the bridge's lightweight group overview separately from Baileys'
// full-metadata method. Listing does not need participant rosters, and a
// single unavailable group must not make the account's entire group list fail.
const groupsTarget = resolve(root, 'node_modules/@oxidezap/baileyrs/lib/Socket/groups.js');
const groupsSource = await readFile(groupsTarget, 'utf8');
const overviewMethod = `        groupFetchParticipatingOverviews: async () => ctx.withClient(client => client.groupFetchAllParticipating()),
`;
if (!groupsSource.includes(overviewMethod)) {
  const groupMethod = `        groupFetchAllParticipating: async () => {`;
  if (!groupsSource.includes(groupMethod)) throw new Error('@oxidezap/baileyrs group API changed; review the Cloudflare group overview patch.');
  await writeFile(groupsTarget, groupsSource.replace(groupMethod, `${overviewMethod}${groupMethod}`));
}

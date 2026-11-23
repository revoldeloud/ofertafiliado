import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeWhatsAppGroups } from '../src/whatsapp-groups.mjs';

test('lista grupos usando somente os resumos retornados pelo bridge', () => {
  assert.deepEqual(normalizeWhatsAppGroups({
    '123456789@g.us': { id: '123456789@g.us', subject: ' Ofertas ' },
    '987654321-12345@g.us': { id: '987654321-12345@g.us', subject: '' },
    invalid: { id: 'not-a-group', subject: 'Ignorar' },
  }), [
    { id: '123456789@g.us', title: 'Ofertas' },
    { id: '987654321-12345@g.us', title: 'Grupo sem nome' },
  ]);
});

test('o patch do Baileys expõe o overview sem buscar metadados de cada grupo', async () => {
  const source = await readFile(new URL('../node_modules/@oxidezap/baileyrs/lib/Socket/groups.js', import.meta.url), 'utf8');
  assert.match(source, /groupFetchParticipatingOverviews: async \(\) => ctx\.withClient\(client => client\.groupFetchAllParticipating\(\)\)/);
});

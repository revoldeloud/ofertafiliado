import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveIdentity } from '../src/identity.mjs';
import { createInvitation, me } from '../src/org.mjs';
import { makeCtx, count, reject } from './helpers.mjs';

test('provisiona dono listado em OWNER_EMAILS com organização própria', async () => {
  const { env, deps } = makeCtx({ OWNER_EMAILS: 'novo@example.test' });
  const id = await resolveIdentity(env, 'novo@example.test', deps.now());
  const m = await me(env.DB, id);
  assert.equal(m.memberships.length, 1); assert.equal(m.memberships[0].role, 'owner');
  assert.equal(count(env.DB, 'users', "email='novo@example.test' AND password_hash='!federated'"), 1);
});
test('e-mail desconhecido e sem convite: NOT_PROVISIONED, sem criar usuário', async () => {
  const { env, deps } = makeCtx();
  await reject(resolveIdentity(env, 'intruso@example.test', deps.now()), 'NOT_PROVISIONED');
  assert.equal(count(env.DB, 'users', "email='intruso@example.test'"), 0);
});
test('convite aceito no primeiro acesso; expirado é ignorado; convite fica consumido', async () => {
  const { env, deps, alice, advance } = makeCtx();
  await createInvitation(env.DB, alice, 'a', { email: 'Novo@Example.test', role: 'operator' }, deps.now());
  const id = await resolveIdentity(env, 'novo@example.test', deps.now());
  assert.equal((await me(env.DB, id)).memberships[0].role, 'operator');
  assert.equal(count(env.DB, 'invitations', 'accepted_at IS NULL'), 0);
  await createInvitation(env.DB, alice, 'a', { email: 'tarde@example.test', role: 'viewer' }, deps.now());
  advance(8 * 86_400_000);
  await reject(resolveIdentity(env, 'tarde@example.test', deps.now()), 'NOT_PROVISIONED');
});
test('usuário existente recebe novo convite de outra organização', async () => {
  const { env, deps, bob } = makeCtx();
  await createInvitation(env.DB, bob, 'b', { email: 'alice@example.test', role: 'viewer' }, deps.now());
  const id = await resolveIdentity(env, 'alice@example.test', deps.now());
  assert.deepEqual((await me(env.DB, id)).memberships.map((m) => m.organization_id).sort(), ['a', 'b']);
});
test('apenas dono convida; papel owner não pode ser convidado; convite duplicado é recusado', async () => {
  const { env, deps, alice, oscar } = makeCtx();
  await reject(createInvitation(env.DB, oscar, 'a', { email: 'x@example.test', role: 'viewer' }, deps.now()), 'FORBIDDEN');
  await reject(createInvitation(env.DB, alice, 'a', { email: 'x@example.test', role: 'owner' }, deps.now()), 'INVALID_INVITATION');
  await createInvitation(env.DB, alice, 'a', { email: 'x@example.test', role: 'viewer' }, deps.now());
  await reject(createInvitation(env.DB, alice, 'a', { email: 'x@example.test', role: 'viewer' }, deps.now()), 'INVITATION_EXISTS');
});

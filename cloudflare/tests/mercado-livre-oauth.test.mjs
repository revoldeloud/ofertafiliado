import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beginMercadoLivreOAuth, finishMercadoLivreOAuth } from '../src/mercado-livre-oauth.mjs';
import { getCredentials } from '../src/connections.mjs';
import { makeCtx, reject } from './helpers.mjs';

const credentials = { client_id: '1234567', client_secret: 'client-secret-test' };

test('OAuth Mercado Livre vincula state ao dono, troca código no servidor e consome state uma vez', async () => {
  const c = makeCtx();
  const calls = [];
  c.deps.fetch = async (input, init) => {
    const url = new URL(String(input)); calls.push({ url, init });
    if (url.pathname === '/oauth/token') return Response.json({ access_token: 'access-token-0123456789', refresh_token: 'refresh-token-0123456789' });
    if (url.pathname === '/users/me') return Response.json({ id: 123 });
    throw new Error('unexpected endpoint');
  };
  const auth = await beginMercadoLivreOAuth(c.env, c.deps, c.alice, 'a', credentials, 'https://app.example.test/v1/orgs/a/connections/mercado_livre/authorize');
  const authorization = new URL(auth.authorization_url);
  assert.equal(authorization.origin, 'https://auth.mercadolivre.com.br');
  assert.equal(authorization.searchParams.get('client_id'), credentials.client_id);
  assert.equal(authorization.searchParams.get('redirect_uri'), 'https://app.example.test/v1/oauth/mercado_livre/callback');
  const state = authorization.searchParams.get('state');
  assert.match(state, /^[A-Za-z0-9_-]{40,50}$/);
  assert.equal((await c.db.prepare('SELECT count(*) n FROM mercado_livre_oauth_states').first()).n, 1);
  const callback = `https://app.example.test/v1/oauth/mercado_livre/callback?code=one-time-code&state=${state}`;
  const result = await finishMercadoLivreOAuth(c.env, c.deps, c.alice, callback);
  assert.equal(result.result.status, 'verified');
  assert.equal(calls[0].init.headers['content-type'], 'application/x-www-form-urlencoded');
  const exchange = new URLSearchParams(calls[0].init.body);
  assert.equal(exchange.get('grant_type'), 'authorization_code');
  assert.equal(exchange.get('client_secret'), credentials.client_secret);
  assert.equal(exchange.get('redirect_uri'), auth.redirect_uri);
  assert.deepEqual(await getCredentials(c.env, 'a', 'mercado_livre'), {
    access_token: 'access-token-0123456789', refresh_token: 'refresh-token-0123456789',
    client_id: credentials.client_id, client_secret: credentials.client_secret,
  });
  await reject(finishMercadoLivreOAuth(c.env, c.deps, c.alice, callback), 'OAUTH_STATE_INVALID');
});

test('OAuth Mercado Livre rejeita state de outro usuário e credenciais malformadas', async () => {
  const c = makeCtx();
  await assert.rejects(beginMercadoLivreOAuth(c.env, c.deps, c.oscar, 'a', credentials, 'https://app.example.test/x'), (e) => e.code === 'FORBIDDEN');
  await assert.rejects(beginMercadoLivreOAuth(c.env, c.deps, c.alice, 'a', { ...credentials, client_id: 'x' }, 'https://app.example.test/x'), (e) => e.code === 'INVALID_CREDENTIALS');
  const auth = await beginMercadoLivreOAuth(c.env, c.deps, c.alice, 'a', credentials, 'https://app.example.test/x');
  const state = new URL(auth.authorization_url).searchParams.get('state');
  await assert.rejects(finishMercadoLivreOAuth(c.env, c.deps, c.bob, `https://app.example.test/v1/oauth/mercado_livre/callback?code=x&state=${state}`), (e) => e.code === 'OAUTH_STATE_INVALID');
});

test('OAuth Mercado Livre só usa origem HTTPS fixa configurada', async () => {
  const c = makeCtx();
  await assert.rejects(beginMercadoLivreOAuth(c.env, c.deps, c.alice, 'a', credentials, 'https://attacker.example/v1/orgs/a'), (e) => e.code === 'OAUTH_NOT_CONFIGURED');
  await assert.rejects(beginMercadoLivreOAuth({ ...c.env, PUBLIC_APP_ORIGIN: 'http://app.example.test' }, c.deps, c.alice, 'a', credentials, 'http://app.example.test/v1/orgs/a'), (e) => e.code === 'OAUTH_NOT_CONFIGURED');
});

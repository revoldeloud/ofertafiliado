import { defaultDeps } from './deps.mjs';
import { fail } from './errors.mjs';
import { respond, errorResponse, readJson, readOptionalJson, assertSafeMutation } from './http.mjs';
import { emailFromRequest } from './access.mjs';
import { resolveIdentity } from './identity.mjs';
import * as campaigns from './campaigns.mjs';
import * as connections from './connections.mjs';
import * as destinations from './destinations.mjs';
import * as offers from './offers.mjs';
import { runShopeeTool } from './shopee-tools.mjs';
import * as pubs from './publications.mjs';
import { dispatchJob } from './dispatch.mjs';
import { runScheduler } from './scheduler.mjs';
import * as templates from './templates.mjs';
import { evolutionState, evolutionQr, evolutionGroups } from './adapters/evolution.mjs';
import { requireRole } from './guards.mjs';
import { setAffiliateLink } from './affiliate-links.mjs';
import * as org from './org.mjs';
import { beginMercadoLivreOAuth, finishMercadoLivreOAuth } from './mercado-livre-oauth.mjs';

const routes = [];
const route = (method, pattern, handler, status = 200) =>
  routes.push({ method, status, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler });
const O = '/v1/orgs/:org';

route('GET', `${O}/message-template`, c=>templates.getTemplate(c.env.DB,c.identity,c.p.org));
route('PUT', `${O}/message-template`, async c=>templates.saveTemplate(c.env.DB,c.identity,c.p.org,await readJson(c.request)));
route('PUT', `${O}/offers/:id/affiliate-link`, async c=>setAffiliateLink(c.env.DB,c.identity,c.p.org,c.p.id,await readJson(c.request)));
for(const [suffix,fn] of [['state',evolutionState],['groups',evolutionGroups],['qr',evolutionQr]]) {
 route(suffix==='qr' ? 'POST' : 'GET',`${O}/whatsapp/${suffix}`,async c=>{
  await requireRole(c.env.DB,c.identity,c.p.org,'owner');
  const creds=await connections.getCredentials(c.env,c.p.org,'evolution');
  return fn(c.env,c.deps,creds);
 });
}
route('GET', '/v1/me' , (c) => org.me(c.env.DB, c.identity));
route('GET', `${O}/overview`, (c) => org.overview(c.env.DB, c.identity, c.p.org, c.deps.now()));
route('GET', `${O}/campaigns`, async (c) => ({ items: await campaigns.listCampaigns(c.env.DB, c.identity, c.p.org) }));
route('POST', `${O}/campaigns`, async (c) => campaigns.createCampaign(c.env.DB, c.identity, c.p.org, await readJson(c.request)), 201);
route('PATCH', `${O}/campaigns/:id`, async (c) => campaigns.updateCampaign(c.env.DB, c.identity, c.p.org, c.p.id, await readJson(c.request)));
route('POST', `${O}/campaigns/:id/pause`, (c) => campaigns.pauseCampaign(c.env.DB, c.identity, c.p.org, c.p.id));
route('POST', `${O}/campaigns/:id/resume`, (c) => campaigns.resumeCampaign(c.env.DB, c.identity, c.p.org, c.p.id));
route('POST', `${O}/campaigns/:id/activate`, (c) => campaigns.activateCampaign(c.env.DB, c.identity, c.p.org, c.p.id));

route('GET', `${O}/connections`, async (c) => ({ items: await connections.listConnections(c.env.DB, c.identity, c.p.org) }));
route('POST', `${O}/connections/mercado_livre/authorize`, async (c) => beginMercadoLivreOAuth(c.env, c.deps, c.identity, c.p.org, await readJson(c.request), c.request.url));
route('GET', '/v1/oauth/mercado_livre/callback', async (c) => {
  const { result } = await finishMercadoLivreOAuth(c.env, c.deps, c.identity, c.request.url);
  const destination = new URL('/', c.request.url);
  destination.searchParams.set('oauth', result.status === 'verified' ? 'mercado_livre_connected' : 'mercado_livre_error');
  return Response.redirect(destination.toString(), 303);
});
route('PUT', `${O}/connections/:provider`, async (c) => connections.saveConnection(c.env, c.deps, c.identity, c.p.org, c.p.provider, await readJson(c.request)));
route('POST', `${O}/connections/:provider/verify`, (c) => connections.verifyConnection(c.env, c.deps, c.identity, c.p.org, c.p.provider));
route('DELETE', `${O}/connections/:provider`, (c) => connections.deleteConnection(c.env, c.identity, c.p.org, c.p.provider));

route('GET', `${O}/destinations`, async (c) => ({ items: await destinations.listDestinations(c.env.DB, c.identity, c.p.org) }));
route('POST', `${O}/destinations`, async (c) => destinations.addDestination(c.env, c.deps, c.identity, c.p.org, await readJson(c.request)), 201);
route('PATCH', `${O}/destinations/:id`, async (c) => destinations.updateDestination(c.env.DB, c.identity, c.p.org, c.p.id, await readJson(c.request)));
route('POST', `${O}/destinations/:id/verify`, (c) => destinations.reverifyDestination(c.env, c.deps, c.identity, c.p.org, c.p.id));
route('POST', `${O}/destinations/:id/test`, (c) => destinations.testDestination(c.env, c.deps, c.identity, c.p.org, c.p.id));

route('POST', `${O}/offers/search`, async (c) => offers.searchOffers(c.env, c.deps, c.identity, c.p.org, await readJson(c.request)));
route('GET', `${O}/offers`, async (c) => ({ items: await offers.listOffers(c.env.DB, c.identity, c.p.org) }));
route('POST', `${O}/offers/:id/shopee-short-link`, (c) => offers.shortenShopeeOffer(c.env, c.deps, c.identity, c.p.org, c.p.id));
route('POST', `${O}/shopee-tools`, async (c) => runShopeeTool(c.env,c.deps,c.identity,c.p.org,await readJson(c.request)));

route('GET', `${O}/publications`, async (c) => ({ items: await pubs.listJobs(c.env.DB, c.identity, c.p.org, c.url.searchParams.get('status')) }));
route('POST', `${O}/publications`, async (c) => pubs.createJob(c.env, c.deps, c.identity, c.p.org, await readJson(c.request)), 201);
route('POST', `${O}/publications/:id/approve`, async (c) => {
  const body = await readOptionalJson(c.request);
  const job = await pubs.approveJob(c.env.DB, c.identity, c.p.org, c.p.id, c.deps.now());
  if (body.send_now !== true) return { job };
  const dispatch = await dispatchJob(c.env, c.deps, c.p.id);
  return { job: await pubs.getJob(c.env.DB, c.p.org, c.p.id), dispatch };
});
route('POST', `${O}/publications/:id/cancel`, (c) => pubs.cancelJob(c.env.DB, c.identity, c.p.org, c.p.id));
route('POST', `${O}/publications/:id/retry`, async (c) => pubs.retryJob(c.env.DB, c.identity, c.p.org, c.p.id, await readOptionalJson(c.request)));

route('POST', `${O}/publishing/pause`, (c) => org.setPublishing(c.env.DB, c.identity, c.p.org, false));
route('POST', `${O}/publishing/resume`, (c) => org.setPublishing(c.env.DB, c.identity, c.p.org, true));
route('GET', `${O}/audit-events`, async (c) => ({ items: await org.listAudit(c.env.DB, c.identity, c.p.org) }));
route('GET', `${O}/members`, (c) => org.listMembers(c.env.DB, c.identity, c.p.org));
route('DELETE', `${O}/members/:id`, (c) => org.revokeMember(c.env.DB, c.identity, c.p.org, c.p.id));
route('POST', `${O}/invitations`, async (c) => org.createInvitation(c.env.DB, c.identity, c.p.org, await readJson(c.request), c.deps.now()), 201);
route('DELETE', `${O}/invitations/:id`, (c) => org.revokeInvitation(c.env.DB, c.identity, c.p.org, c.p.id));

/** Fábrica: testes injetam fetch/relógio; produção usa as dependências padrão. */
export function createHandler(overrides = {}) {
  const deps = { ...defaultDeps(), ...overrides };
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      try {
        if (url.pathname === '/health' && request.method === 'GET') {
          await env.DB.prepare('SELECT 1 AS ok').first();
          return respond({ status: 'ok', stage: 'api' });
        }
        if (!url.pathname.startsWith('/v1/')) fail('NOT_FOUND', 404);
        assertSafeMutation(request);
        const email = await emailFromRequest(request, env, deps);
        const identity = await resolveIdentity(env, email, deps.now());
        let pathMatched = false;
        for (const r of routes) {
          const m = r.re.exec(url.pathname);
          if (!m) continue;
          pathMatched = true;
          if (r.method !== request.method) continue;
          const data = await r.handler({ env, deps, request, url, identity, p: m.groups || {} });
          if (data instanceof Response) return data;
          return respond(data, r.status);
        }
        fail(pathMatched ? 'METHOD_NOT_ALLOWED' : 'NOT_FOUND', pathMatched ? 405 : 404);
      } catch (e) { return errorResponse(e, url.pathname); }
    },
    async scheduled(_event, env, ctx) {
      ctx.waitUntil(runScheduler(env, deps).catch(() => console.log(JSON.stringify({ level: 'error', msg: 'scheduler_failed' }))));
    },
  };
}
export default createHandler();


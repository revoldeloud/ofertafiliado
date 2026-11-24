import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';

/** Shim mínimo de D1 sobre node:sqlite, com batch transacional (semântica equivalente à do D1). */
export function makeDb() {
  const raw = new DatabaseSync(':memory:');
  for (const f of ['0001_baseline.sql', '0002_p0_platform.sql', '0003_offer_price_observations.sql', '0004_marketplace_engine.sql', '0005_mercado_livre_oauth.sql', '0006_campaign_keyword_cursor.sql', '0007_campaign_ranking_mode.sql', '0008_search_monitors.sql']) raw.exec(fs.readFileSync(new URL('../migrations/' + f, import.meta.url), 'utf8'));
  class Statement {
    constructor(sql) { this.sql = sql; this.params = []; }
    bind(...p) { this.params = p; return this; }
    async first() { return raw.prepare(this.sql).get(...this.params) || null; }
    async all() { return { results: raw.prepare(this.sql).all(...this.params) }; }
    async run() { const r = raw.prepare(this.sql).run(...this.params); return { results: [], meta: { changes: Number(r.changes) } }; }
    async exec() { return /^\s*select/i.test(this.sql) ? this.all().then((r) => ({ ...r, meta: { changes: 0 } })) : this.run(); }
  }
  return {
    raw,
    prepare: (s) => new Statement(s),
    batch: async (xs) => {
      raw.exec('BEGIN');
      try { const out = []; for (const x of xs) out.push(await x.exec()); raw.exec('COMMIT'); return out; }
      catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
}
export const count = (db, table, where = '1=1') => db.raw.prepare(`SELECT count(*) n FROM ${table} WHERE ${where}`).get().n;

const KEY = Buffer.alloc(32, 7).toString('base64');
export const TOKEN = '123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
export const SHOPEE = { appId: 'app12345', secret: 'segredo-super-secreto' };
export const ALIEXPRESS = { appKey: '12345678', appSecret: 'ali-segredo-super-secreto', trackingId: 'meutracking' };

/** Mundo simulado: Telegram + Shopee. Nenhuma chamada de rede real. */
export function makeWorld() {
  return {
    telegram: {
      token: TOKEN, botId: 777, calls: [], sent: [], queue: [],
      chats: { '@canalofertas': { id: -1001234567890, type: 'channel', title: 'Canal Ofertas', member: { status: 'administrator', can_post_messages: true } } },
    },
    shopee: { calls: [], status: 200, errors: null, nodes: [], shortLink: 'https://shopee.com.br/short', results: {} },
    aliexpress: { calls: [], status: 200, products: [], totalPages: 1, error: null },
  };
}
export const aliProduct = (id, extra = {}) => ({ product_id: String(id), product_title: `Produto AliExpress ${id}`, product_detail_url: `https://www.aliexpress.com/item/${id}.html`, promotion_link: `http://s.click.aliexpress.com/e/${id}`, product_main_image_url: `https://ae01.alicdn.com/kf/${id}.jpg`, target_app_sale_price: '29.90', target_app_sale_price_currency: 'BRL', target_original_price: '39.90', target_original_price_currency: 'BRL', discount: '25%', commission_rate: '3.5%', lastest_volume: 120, ...extra });
export const node = (id, extra = {}) => ({
  itemId: String(id), productName: `Panela SSD Produto ${id}`, productLink: `https://shopee.com.br/product/1/${id}`, offerLink: `https://s.shopee.com.br/link${id}`,
  imageUrl: `https://down-br.img.susercontent.com/file/${id}`, priceMin: '29.90', priceMax: '29.90', priceDiscountRate: 20, ratingStar: '4.8', commissionRate: '0.1', ...extra,
});
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
export function makeFetch(world) {
  return async (input, init = {}) => {
    const url = new URL(String(input));
    if (url.hostname === 'api.telegram.org') {
      const [, bot, method] = /^\/bot([^/]+)\/(\w+)$/.exec(url.pathname) || [];
      const payload = init.body ? JSON.parse(init.body) : {};
      const t = world.telegram;
      t.calls.push({ method, payload });
      if (bot !== t.token) return json(401, { ok: false, description: 'Unauthorized' });
      if (method === 'getMe') return json(200, { ok: true, result: { id: t.botId, is_bot: true } });
      if (method === 'getChat') { const c = t.chats[String(payload.chat_id)] || Object.values(t.chats).find((x) => String(x.id) === String(payload.chat_id)); return c ? json(200, { ok: true, result: { id: c.id, type: c.type, title: c.title } }) : json(400, { ok: false, description: 'Bad Request: chat not found' }); }
      if (method === 'getChatMember') { const c = Object.values(t.chats).find((x) => String(x.id) === String(payload.chat_id)); return json(200, { ok: true, result: c.member }); }
      if (method === 'sendMessage' || method === 'sendPhoto') {
        const next = t.queue.shift();
        if (next === 'network') throw new TypeError('network');
        if (next) return json(next.status, next.body);
        t.sent.push({ method, payload });
        return json(200, { ok: true, result: { message_id: 1000 + t.sent.length } });
      }
      return json(404, { ok: false, description: 'not found' });
    }
    if (url.hostname === 'open-api.affiliate.shopee.com.br') {
      world.shopee.calls.push({ headers: init.headers, body: init.body });
      if (world.shopee.status !== 200) return json(world.shopee.status, {});
      if (world.shopee.errors) return json(200, { errors: world.shopee.errors });
      const query=JSON.parse(init.body).query;
      if (query.includes('generateShortLink(input:')) return json(200, { data: { generateShortLink: { shortLink: world.shopee.shortLink, longLink:'https://shopee.com.br/track' } } });
      const tool=query.match(/(?:query|mutation)\s*\{\s*(shopOfferV2|shopeeOfferV2|conversionReport|validatedReport|listItemFeeds|getItemFeedData|generateBatchShortLink)\b/);
      if(tool){const key=tool[1];return json(200,{data:{[key]:world.shopee.results[key]??(key==='generateBatchShortLink'?{total:0,successCount:0,links:[]}:{nodes:[],pageInfo:{page:1,limit:20,hasNextPage:false,scrollId:null}})}});}
      return json(200, { data: { productOfferV2: { nodes: world.shopee.nodes, pageInfo: { hasNextPage: false } } } });
    }
    if (url.hostname === 'api-sg.aliexpress.com') {
      const ae = world.aliexpress;
      ae.calls.push({ body: init.body, headers: init.headers, redirect: init.redirect });
      if (ae.status !== 200) return json(ae.status, ae.error ? { error_response: ae.error } : {});
      const params = new URLSearchParams(init.body || '');
      const key = `${params.get('method')?.replaceAll('.', '_')}_response`;
      return json(200, { [key]: { resp_result: { resp_code: 200, resp_msg: 'success', result: { products: { product: ae.products }, current_page_no: Number(params.get('page_no') || 1), total_page_no: ae.totalPages, is_finished: Number(params.get('page_no') || 1) >= ae.totalPages } } } });
    }
    throw new Error('host inesperado: ' + url.hostname);
  };
}
export function makeCtx(overrides = {}) {
  const db = makeDb(), world = makeWorld(), clock = { t: new Date('2026-11-13T12:00:00Z') };
  const env = { DB: db, ENCRYPTION_KEY: KEY, ENVIRONMENT: 'production', OWNER_EMAILS: 'alice@example.test', PUBLIC_APP_ORIGIN: 'https://app.example.test', ...overrides };
  const deps = { fetch: makeFetch(world), now: () => new Date(clock.t), random: () => 0.5 };
  db.raw.exec(`INSERT INTO organizations(id,name) VALUES('a','A'),('b','B');
    INSERT INTO users(id,email,password_hash) VALUES('alice','alice@example.test','!federated'),('oscar','oscar@example.test','!federated'),('viewer','viewer@example.test','!federated'),('bob','bob@example.test','!federated');
    INSERT INTO memberships VALUES('alice','a','owner'),('oscar','a','operator'),('viewer','a','viewer'),('bob','b','owner');`);
  const advance = (ms) => { clock.t = new Date(clock.t.getTime() + ms); };
  return { db, world, clock, env, deps, advance, alice: { userId: 'alice', email: 'alice@example.test' }, oscar: { userId: 'oscar' }, viewer: { userId: 'viewer' }, bob: { userId: 'bob' } };
}
export const reject = (p, code) => import('node:assert/strict').then(({ default: assert }) => assert.rejects(p, (e) => e.code === code, `esperado ${code}`));

/** Organização 'a' pronta: conexões verificadas, destino habilitado, campanha em rascunho e N ofertas. */
export async function setup(c, { offers = 2, campaign = {}, activate = false } = {}) {
  const { saveConnection } = await import('../src/connections.mjs');
  const { addDestination, updateDestination } = await import('../src/destinations.mjs');
  const { createCampaign, activateCampaign } = await import('../src/campaigns.mjs');
  const { searchOffers } = await import('../src/offers.mjs');
  c.world.shopee.nodes = Array.from({ length: offers }, (_, i) => node(i + 1, { priceDiscountRate: 10 * (offers - i) }));
  await saveConnection(c.env, c.deps, c.alice, 'a', 'shopee', { app_id: SHOPEE.appId, secret: SHOPEE.secret });
  await saveConnection(c.env, c.deps, c.alice, 'a', 'telegram', { bot_token: TOKEN });
  const destination = await addDestination(c.env, c.deps, c.alice, 'a', { channel: 'telegram', chat: '@canalofertas' });
  await updateDestination(c.db, c.alice, 'a', destination.id, { enabled: true });
  let cam = await createCampaign(c.db, c.alice, 'a', { name: 'Casa', niche: 'casa', marketplace: 'shopee', keywords: 'panela', destination_id: destination.id, ...campaign });
  if (activate) cam = await activateCampaign(c.db, c.alice, 'a', cam.id);
  const found = await searchOffers(c.env, c.deps, c.alice, 'a', { marketplace: 'shopee', keywords: 'panela' });
  return { destination, campaign: cam, offers: found.items };
}


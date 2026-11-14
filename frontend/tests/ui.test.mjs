// Simulação da interface COMPILADA (dist/app.js) em jsdom, com API simulada na mesma origem.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const bundle = fs.readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/<script[^>]*><\/script>/, '').replace(/<link[^>]*>/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function boot(handler) {
  const dom = new JSDOM(html, { url: 'https://app.example.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window, calls = [];
  w.fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method: init.method || 'GET', path: url, body, headers: init.headers || {} });
    const [status, data] = (await handler(init.method || 'GET', url, body)) || [404, { code: 'NOT_FOUND' }];
    return { ok: status < 400, status, json: async () => data };
  };
  w.confirm = () => true;
  w.eval(bundle);
  const q = (sel) => w.document.querySelector(sel);
  const text = () => w.document.body.textContent;
  const waitFor = async (fn, what) => { for (let i = 0; i < 80; i++) { try { const v = fn(); if (v) return v; } catch {} await sleep(25); } throw new Error('timeout: ' + what + '\n' + text().slice(0, 400)); };
  const btn = (label) => [...w.document.querySelectorAll('button')].find((b) => b.textContent.trim() === label || b.getAttribute('aria-label') === label)
    || [...w.document.querySelectorAll('aside nav button')].find((b) => b.textContent.trim().endsWith(label));
  const click = async (label) => { const b = await waitFor(() => btn(label), 'botão ' + label); b.click(); await sleep(20); };
  const type = (el, value) => { const proto = el.tagName === 'SELECT' ? w.HTMLSelectElement.prototype : w.HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value); el.dispatchEvent(new w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
  const byLabel = (label) => [...w.document.querySelectorAll('label')].find((l) => l.textContent.startsWith(label))?.querySelector('input,select');
  return { w, calls, q, text, waitFor, click, type, byLabel, btn };
}
const me = (role = 'owner') => ({ user: { id: 'u1', email: 'dono@example.test' }, memberships: [{ organization_id: 'o1', organization_name: 'Minha Org', role, publishing_enabled: 1 }] });
const overview = { organization: { id: 'o1', name: 'Minha Org', publishing_enabled: 1 }, role: 'owner', campaigns: { draft: 1, active: 0, paused: 0 }, offers: 3, destinations: { total: 1, enabled: 1 }, jobs: { pending_approval: 2, sent: 5 }, sent_last_7d: 5, connections: [{ provider: 'shopee', status: 'verified' }] };

test('carrega a visão geral com dados reais da API e envia o cabeçalho anti-CSRF', async () => {
  const ui = await boot((m, p) => (p === '/v1/me' ? [200, me()] : p.endsWith('/overview') ? [200, overview] : [404, {}]));
  await ui.waitFor(() => ui.text().includes('Sua operação, em um só lugar') && ui.text().includes('Minha Org'), 'overview');
  assert.ok(ui.text().includes('Enviadas (7 dias)') && ui.text().includes('Conectar a Shopee'));
  assert.ok(ui.calls.every((c) => c.headers['x-requested-with'] === 'ofertafiliado'));
  assert.ok(ui.text().includes('dono@example.test') && ui.text().includes('Proprietário'));
});
test('usuário sem acesso vê mensagem clara e nenhuma tela de operação', async () => {
  const ui = await boot((m, p) => (p === '/v1/me' ? [403, { code: 'NOT_PROVISIONED' }] : null));
  await ui.waitFor(() => ui.text().includes('ainda não tem acesso'), 'mensagem');
  assert.ok(!ui.text().includes('Campanhas'));
});
test('criar campanha: valida via API, envia corpo tipado e atualiza a lista; ativar chama o endpoint', async () => {
  const items = [];
  const ui = await boot((m, p, b) => {
    if (p === '/v1/me') return [200, me()];
    if (p.endsWith('/destinations')) return [200, { items: [{ id: 'd1', title: 'Canal X', external_id: '-1', enabled: 1, verified_at: '2026-01-01 00:00:00' }] }];
    if (p.endsWith('/campaigns') && m === 'GET') return [200, { items }];
    if (p.endsWith('/campaigns') && m === 'POST') { const c = { id: 'c1', status: 'draft', last_run_at: null, auto_approve: 0, exclude_keywords: '', min_price: b.min_price, max_price: b.max_price, ...b }; items.push(c); return [201, c]; }
    if (p.endsWith('/c1/activate')) { items[0].status = 'active'; return [200, items[0]]; }
    return [404, {}];
  });
  await ui.click('Campanhas');
  await ui.waitFor(() => ui.text().includes('Nenhuma campanha por enquanto'), 'vazio');
  await ui.click('＋ Nova campanha');
  const dlg = await ui.waitFor(() => ui.q('[role=dialog]'), 'modal');
  ui.type(ui.byLabel('Nome'), 'Cozinha'); ui.type(ui.byLabel('Nicho'), 'casa'); ui.type(ui.byLabel('Palavras-chave'), 'panela');
  ui.type(ui.byLabel('Preço mín.'), '30'); ui.type(ui.byLabel('Destino'), 'd1');
  assert.ok(dlg.textContent.includes('Aprovar e publicar automaticamente')); // dono vê a opção
  await ui.click('Salvar');
  await ui.waitFor(() => ui.text().includes('Cozinha') && !ui.q('[role=dialog]'), 'lista');
  const post = ui.calls.find((c) => c.method === 'POST' && c.path.endsWith('/campaigns'));
  assert.deepEqual({ ...post.body }, { name: 'Cozinha', marketplace: 'shopee', niche: 'casa', keywords: 'panela', exclude_keywords: '', min_price: 30, max_price: null, interval_minutes: 60, destination_id: 'd1', auto_approve: false });
  await ui.click('Ativar');
  await ui.waitFor(() => ui.text().includes('Ativa'), 'ativa');
});
test('erro da API é exibido em português, sem vazar códigos crus', async () => {
  const ui = await boot((m, p) => (p === '/v1/me' ? [200, me()] : p.endsWith('/campaigns') && m === 'GET' ? [200, { items: [] }] : p.endsWith('/destinations') ? [200, { items: [] }] : p.endsWith('/campaigns') ? [400, { code: 'INVALID_CAMPAIGN' }] : [404, {}]));
  await ui.click('Campanhas'); await ui.click('＋ Nova campanha');
  ui.type(await ui.waitFor(() => ui.byLabel('Nome'), 'form'), 'Ab'); ui.type(ui.byLabel('Nicho'), 'cc');
  await ui.click('Salvar');
  await ui.waitFor(() => ui.text().includes('Dados da campanha inválidos'), 'erro traduzido');
});
test('leitor (viewer) não vê ações de escrita nem credenciais', async () => {
  const ui = await boot((m, p) => (p === '/v1/me' ? [200, me('viewer')] : p.endsWith('/campaigns') ? [200, { items: [{ id: 'c1', name: 'Camp', marketplace: 'shopee', niche: 'n', keywords: '', status: 'draft', interval_minutes: 60, destination_id: null, auto_approve: 0, last_run_at: null, exclude_keywords: '' }] }] : p.endsWith('/destinations') ? [200, { items: [] }] : p.endsWith('/connections') ? [200, { items: [] }] : [404, {}]));
  await ui.click('Campanhas'); await ui.waitFor(() => ui.text().includes('Camp'), 'lista');
  for (const l of ['＋ Nova campanha', 'Ativar', 'Pausar', 'Editar']) assert.equal(ui.btn(l), undefined, l);
  await ui.click('Marketplaces'); await ui.waitFor(() => ui.text().includes('Somente o proprietário gerencia credenciais'), 'viewer sem credenciais');
  assert.equal(ui.q('input[type=password]'), null);
});
test('fila: aprovar e enviar agora; reprocessar entrega incerta exige confirmação e envia o flag', async () => {
  const jobs = [{ id: 'j1', status: 'pending_approval', message_text: '🛍 Panela\n💰 R$ 29,90', campaign_name: 'Camp', created_at: '2026-11-13 12:00:00', last_error: null }, { id: 'j2', status: 'failed', message_text: 'x', campaign_name: 'Camp', created_at: '2026-11-13 12:00:00', last_error: 'UNKNOWN_DELIVERY' }];
  let confirmed = 0;
  const ui = await boot((m, p, b) => {
    if (p === '/v1/me') return [200, me()];
    if (p.includes('/publications?')) return [200, { items: jobs }]; if (p.endsWith('/publications')) return [200, { items: jobs }];
    if (p.endsWith('/j1/approve')) { jobs[0].status = 'sent'; return [200, { job: jobs[0], dispatch: 'sent' }]; }
    if (p.endsWith('/j2/retry')) return [200, {}];
    return [404, {}];
  });
  ui.w.confirm = () => { confirmed++; return true; };
  await ui.click('Publicações'); await ui.waitFor(() => ui.text().includes('R$ 29,90'), 'texto aprovado visível');
  assert.ok(ui.text().includes('Entrega incerta'));
  await ui.click('Aprovar e enviar agora');
  assert.deepEqual(ui.calls.find((c) => c.path.endsWith('/j1/approve')).body, { send_now: true });
  await ui.click('Reprocessar');
  assert.equal(confirmed, 1); assert.deepEqual(ui.calls.find((c) => c.path.endsWith('/j2/retry')).body, { confirm_duplicate_risk: true });
});
test('credenciais: campos sensíveis são password, limpos após salvar, e o token nunca é renderizado', async () => {
  const TOKEN = '123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  let saved = false;
  const ui = await boot((m, p, b) => {
    if (p === '/v1/me') return [200, me()];
    if (p.endsWith('/connections') && m === 'GET') return [200, { items: saved ? [{ id: 'k', provider: 'telegram', status: 'verified', last_verified_at: '2026-11-13 12:00:00', last_error: null }] : [] }];
    if (p.endsWith('/destinations')) return [200, { items: [] }];
    if (p.endsWith('/connections/telegram') && m === 'PUT') { saved = true; return [200, { provider: 'telegram', status: 'verified' }]; }
    return [404, {}];
  });
  await ui.click('Canais');
  const input = await ui.waitFor(() => ui.byLabel('Token do bot'), 'campo'); assert.equal(input.type, 'password');
  ui.type(input, TOKEN); await ui.click('Salvar e verificar');
  await ui.waitFor(() => ui.text().includes('Token salvo e verificado'), 'ok');
  assert.equal(ui.byLabel('Token do bot').value, ''); assert.ok(!ui.w.document.documentElement.outerHTML.includes(TOKEN));
  assert.ok(ui.text().includes('Indisponível') && ui.text().includes('não usa QR code'));
});
test('menu móvel abre e fecha; navegação marca a página atual', async () => {
  const ui = await boot((m, p) => (p === '/v1/me' ? [200, me()] : p.endsWith('/overview') ? [200, overview] : [404, {}]));
  await ui.waitFor(() => ui.text().includes('Minha Org'), 'app');
  assert.ok(ui.q('aside').className.includes('-translate-x-full'));
  await ui.click('Abrir menu'); assert.ok(!ui.q('aside').className.includes('-translate-x-full') || ui.q('aside').className.includes('translate-x-0'));
  await ui.click('Fechar menu'); assert.ok(ui.q('aside').className.includes('-translate-x-full'));
  assert.equal(ui.q('[aria-current=page]').textContent.includes('Visão geral'), true);
});

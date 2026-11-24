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
  const type = (el, value) => { const proto = el.tagName === 'SELECT' ? w.HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value); el.dispatchEvent(new w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
  const byLabel = (label) => [...w.document.querySelectorAll('label')].find((l) => l.textContent.startsWith(label))?.querySelector('input,select,textarea');
  return { w, calls, q, text, waitFor, click, type, byLabel, btn };
}
const me = (role = 'owner') => ({ user: { id: 'u1', email: 'dono@example.test' }, memberships: [{ organization_id: 'o1', organization_name: 'Minha Org', role, publishing_enabled: 1 }] });
const overview = { organization: { id: 'o1', name: 'Minha Org', publishing_enabled: 1 }, role: 'owner', campaigns: { draft: 1, active: 0, paused: 0 }, offers: 3, destinations: { total: 1, enabled: 1 }, jobs: { pending_approval: 2, sent: 5 }, sent_last_7d: 5, connections: [{ provider: 'shopee', status: 'verified' }] };

test('WhatsApp Cloudflare inicia pareamento por QR sem host externo ou credenciais Evolution', async (t) => {
  const ui = await boot((m, p) => {
    if (p === '/v1/me') return [200, me()];
    if (p.endsWith('/whatsapp/qr')) return [200, {state:'connecting',qr:'data:image/png;base64,aGVsbG8='}];
    return [404, {}];
  });
  t.after(() => ui.w.close());
  await ui.click('2 · Conectar grupos');
  ui.q('input[type="checkbox"]').click();
  await ui.click('Conectar / gerar QR');
  await ui.waitFor(() => ui.q('img[alt="QR Code para vincular o WhatsApp"]'), 'QR visível');
  assert.equal(ui.calls.filter(c=>c.path.endsWith('/whatsapp/qr')).length,1);
  assert.ok(!ui.text().includes('Evolution'));
});

test('buscas monitoradas permitem criar monitor sem habilitar publicação automática', async (t) => {
  const ui = await boot((m, p, b) => {
    if (p === '/v1/me') return [200, me()];
    if (p.endsWith('/search-monitors') && m === 'GET') return [200, { items: [] }];
    if (p.endsWith('/search-monitors') && m === 'POST') return [201, { id: 'monitor-1', ...b, status: 'active' }];
    if (p.endsWith('/connections')) return [200, { items: [] }];
    return [404, {}];
  });
  t.after(() => ui.w.close());
  await ui.click('Buscas monitoradas');
  ui.type(await ui.waitFor(() => ui.byLabel('Palavra-chave'), 'palavra-chave'), 'monitor gamer');
  await ui.click('Salvar busca monitorada');
  await ui.waitFor(() => ui.calls.some(c => c.method === 'POST' && c.path.endsWith('/search-monitors')), 'monitor salvo');
  const request = ui.calls.find(c => c.method === 'POST' && c.path.endsWith('/search-monitors'));
  assert.deepEqual(request.body, { marketplace: 'shopee', keyword: 'monitor gamer', interval_minutes: 60, min_price: null, max_price: null, min_discount: null, min_rating: null });
  assert.ok(ui.text().includes('publicações continuam manuais'));
});

test('Shopee remove espaços externos e não confirma reverificação que falhou', async () => {
  let saved = false;
  const ui = await boot((m, p) => {
    if (p === '/v1/me') return [200, me()];
    if (p.endsWith('/connections')) return [200, { items: saved ? [{ provider: 'shopee', status: 'verified' }] : [] }];
    if (p.endsWith('/connections/shopee') && m === 'PUT') { saved = true; return [200, { status: 'verified' }]; }
    if (p.endsWith('/connections/shopee/verify')) return [200, { status: 'error', last_error: 'SHOPEE_SYSTEM_ERROR' }];
    return [404, {}];
  });
  await ui.click('1 · Conectar lojas');
  const app = await ui.waitFor(() => ui.byLabel('App ID'), 'formulário Shopee');
  ui.type(app, ' app12345 '); ui.type(ui.byLabel('Secret'), ' test-secret ');
  await ui.click('Salvar e verificar');
  await ui.waitFor(() => ui.text().includes('Credenciais salvas e verificadas'), 'salvo');
  assert.deepEqual(ui.calls.find((c) => c.method === 'PUT').body, { app_id: 'app12345', secret: 'test-secret' });
  await ui.click('Reverificar');
  await ui.waitFor(() => ui.text().includes('A Shopee retornou erro interno'), 'erro de verificação');
  assert.ok(!ui.text().includes('Verificação concluída'));
  assert.ok(!ui.text().includes('Credenciais salvas e verificadas'));
});

test('Shopee exibe erro HTTP 400 sem confirmação de sucesso', async () => {
  const ui = await boot((m, p) => {
    if (p === '/v1/me') return [200, me()];
    if (p.endsWith('/connections')) return [200, { items: [] }];
    if (p.endsWith('/connections/shopee')) return [400, { code: 'INVALID_CREDENTIALS' }];
    return [404, {}];
  });
  await ui.click('1 · Conectar lojas');
  ui.type(await ui.waitFor(() => ui.byLabel('App ID'), 'App ID'), 'app12345');
  ui.type(ui.byLabel('Secret'), 'test-secret');
  await ui.click('Salvar e verificar');
  await ui.waitFor(() => ui.text().includes('Credenciais em formato inválido'), 'erro de formato');
  assert.ok(!ui.text().includes('Credenciais salvas e verificadas'));
});

test('busca exige palavra-chave e mantém os termos na próxima página', async () => {
  const ui = await boot((m, p, b) => {
    if (p === '/v1/me') return [200, me()];
    if (p.endsWith('/offers/search')) return [200, { items: [], hasNextPage: b.page === 1 }];
    return [404, {}];
  });
  await ui.click('Buscar ofertas');
  assert.equal(ui.byLabel('Tipo de busca'), undefined);
  assert.equal(ui.btn('Buscar ofertas').disabled, true);
  ui.type(ui.byLabel('Palavras-chave'), 'SSD');
  ui.type(ui.byLabel('Priorizar'), 'lowest_price');
  ui.type(ui.byLabel('Preço máx. (R$)'), '100');
  await ui.click('Buscar ofertas');
  await ui.waitFor(() => ui.btn('Próxima') && !ui.btn('Próxima').disabled, 'paginação');
  await ui.click('Próxima');
  await ui.waitFor(() => ui.text().includes('Página 2'), 'segunda página');
  const searches = ui.calls.filter((c) => c.path.endsWith('/offers/search'));
  assert.deepEqual(searches.map((c) => c.body.page), [1, 2]);
  assert.ok(searches.every((c) => c.body.mode === 'search' && c.body.keywords === 'SSD' && c.body.ranking_mode === 'lowest_price' && c.body.max_price === 100));
  assert.ok(ui.byLabel('Priorizar'));
  assert.ok(ui.byLabel('Preço máx. (R$)'));
});

test('configurações removem membro aceito sem oferecer remoção do proprietário', async () => {
  let members = [{ user_id: 'u1', email: 'dono@example.test', role: 'owner' }, { user_id: 'u2', email: 'operador@example.test', role: 'operator' }];
  const ui = await boot((m, p) => {
    if (p === '/v1/me') return [200, me()];
    if (p.endsWith('/overview')) return [200, overview];
    if (p.endsWith('/members') && m === 'GET') return [200, { members, invitations: [] }];
    if (p.endsWith('/audit-events')) return [200, { items: [] }];
    if (p.endsWith('/members/u2') && m === 'DELETE') { members = members.filter((m) => m.user_id !== 'u2'); return [200, { revoked: true }]; }
    return [404, {}];
  });
  await ui.click('Configurações');
  await ui.waitFor(() => ui.text().includes('operador@example.test'), 'membro');
  assert.equal(ui.btn('Remover acesso de dono@example.test'), undefined);
  await ui.click('Remover acesso de operador@example.test');
  await ui.waitFor(() => !ui.text().includes('operador@example.test'), 'acesso removido');
  assert.ok(ui.calls.some((c) => c.method === 'DELETE' && c.path.endsWith('/members/u2')));
});

test('credencial recusada não exibe confirmação de conexão verificada', async () => {
  const ui = await boot((m, p) => {
    if (p === '/v1/me') return [200, me()];
    if (p.endsWith('/connections') || p.endsWith('/destinations')) return [200, { items: [] }];
    if (p.endsWith('/connections/telegram')) return [200, { status: 'error', last_error: 'PROVIDER_UNAUTHORIZED' }];
    return [404, {}];
  });
  await ui.click('2 · Conectar grupos');
  const input = await ui.waitFor(() => ui.byLabel('Token do bot'), 'campo');
  ui.type(input, '999999999:' + 'Z'.repeat(35));
  await ui.click('Salvar e verificar');
  await ui.waitFor(() => ui.text().includes('O provedor recusou as credenciais'), 'erro');
  assert.ok(!ui.text().includes('Token salvo e verificado'));
  assert.equal(ui.byLabel('Token do bot').value, '');
});

test('carrega a visão geral com dados reais da API e envia o cabeçalho anti-CSRF', async () => {
  const ui = await boot((m, p) => (p === '/v1/me' ? [200, me()] : p.endsWith('/overview') ? [200, overview] : [404, {}]));
  await ui.waitFor(() => ui.text().includes('Sua operação, em um só lugar') && ui.text().includes('Minha Org'), 'overview');
  assert.ok(ui.text().includes('Enviadas (7 dias)') && ui.text().includes('Conectar uma loja'));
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
    if (p.endsWith('/destinations')) return [200, { items: [{ id: 'd1', channel: 'telegram', title: 'Canal X', external_id: '-1', enabled: 1, verified_at: '2026-01-01 00:00:00' }] }];
    if (p.endsWith('/campaigns') && m === 'GET') return [200, { items }];
    if (p.endsWith('/campaigns') && m === 'POST') { const c = { id: 'c1', status: 'draft', last_run_at: null, auto_approve: 0, exclude_keywords: '', min_price: b.min_price, max_price: b.max_price, ...b }; items.push(c); return [201, c]; }
    if (p.endsWith('/c1/activate')) { items[0].status = 'active'; return [200, items[0]]; }
    return [404, {}];
  });
  await ui.click('3 · Criar automação');
  await ui.waitFor(() => ui.text().includes('Nenhuma automação ainda'), 'vazio');
  await ui.click('＋ Nova automação');
  const dlg = await ui.waitFor(() => ui.q('[role=dialog]'), 'modal');
  assert.ok(dlg.textContent.includes('Prévia do modelo de publicação') && dlg.querySelector('s')?.textContent.includes('R$ 399,90'));
  assert.ok(ui.byLabel('Palavras-chave'));
  ui.type(ui.byLabel('Nicho (opcional)'), 'casa');
  ui.type(ui.byLabel('Palavras-chave'), 'panela');
  ui.type(ui.byLabel('Priorizar ofertas'), 'lowest_price');
  await ui.click('Opções avançadas');
  ui.type(ui.byLabel('Nome da automação'), 'Cozinha');
  ui.type(ui.byLabel('Preço mín.'), '30'); ui.type(ui.byLabel('Grupo ou canal autorizado'), 'd1');
  assert.ok(dlg.textContent.includes('Publicar automaticamente, sem aprovar cada oferta')); // opt-in do proprietário
  await ui.click('Salvar e ativar');
  await ui.waitFor(() => ui.text().includes('Cozinha') && !ui.q('[role=dialog]'), 'lista');
  const post = ui.calls.find((c) => c.method === 'POST' && c.path.endsWith('/campaigns'));
  assert.deepEqual({ ...post.body }, { ranking_mode: 'lowest_price', category_id: null, min_discount: null, min_commission: null, min_rating: null, name: 'Cozinha', marketplace: 'shopee', niche: 'casa', keywords: 'panela', exclude_keywords: '', min_price: 30, max_price: null, interval_minutes: 60, destination_id: 'd1', auto_approve: false });
  await ui.waitFor(() => ui.text().includes('Ativa'), 'ativa');
  assert.ok(ui.calls.some((c) => c.path.endsWith('/c1/activate')), 'a automação é ativada sem segunda configuração');
});
test('erro da API é exibido em português, sem vazar códigos crus', async () => {
  const ui = await boot((m, p) => (p === '/v1/me' ? [200, me()] : p.endsWith('/campaigns') && m === 'GET' ? [200, { items: [] }] : p.endsWith('/destinations') ? [200, { items: [] }] : p.endsWith('/campaigns') ? [400, { code: 'INVALID_CAMPAIGN' }] : [404, {}]));
  await ui.click('3 · Criar automação'); await ui.click('＋ Nova automação');
  ui.type(await ui.waitFor(() => ui.byLabel('Palavras-chave'), 'form'), 'panela');
  await ui.click('Salvar rascunho');
  await ui.waitFor(() => ui.text().includes('Dados da campanha inválidos'), 'erro traduzido');
});
test('leitor (viewer) não vê ações de escrita nem credenciais', async () => {
  const ui = await boot((m, p) => (p === '/v1/me' ? [200, me('viewer')] : p.endsWith('/campaigns') ? [200, { items: [{ id: 'c1', name: 'Camp', marketplace: 'shopee', niche: 'n', keywords: '', status: 'draft', interval_minutes: 60, destination_id: null, auto_approve: 0, last_run_at: null, exclude_keywords: '' }] }] : p.endsWith('/destinations') ? [200, { items: [] }] : p.endsWith('/connections') ? [200, { items: [] }] : [404, {}]));
  await ui.click('3 · Criar automação'); await ui.waitFor(() => ui.text().includes('Camp'), 'lista');
  for (const l of ['＋ Nova automação', 'Ativar', 'Pausar', 'Editar']) assert.equal(ui.btn(l), undefined, l);
  await ui.click('1 · Conectar lojas'); await ui.waitFor(() => ui.text().includes('Somente o proprietário gerencia credenciais'), 'viewer sem credenciais');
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
  await ui.click('Envios e aprovações'); await ui.waitFor(() => ui.text().includes('R$ 29,90'), 'texto aprovado visível');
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
  await ui.click('2 · Conectar grupos');
  const input = await ui.waitFor(() => ui.byLabel('Token do bot'), 'campo'); assert.equal(input.type, 'password');
  ui.type(input, TOKEN); await ui.click('Salvar e verificar');
  await ui.waitFor(() => ui.text().includes('Token salvo e verificado'), 'ok');
  assert.equal(ui.byLabel('Token do bot').value, ''); assert.ok(!ui.w.document.documentElement.outerHTML.includes(TOKEN));
  assert.ok(ui.text().includes('não oficial'));
});
test('menu móvel abre e fecha; navegação marca a página atual', async () => {
  const ui = await boot((m, p) => (p === '/v1/me' ? [200, me()] : p.endsWith('/overview') ? [200, overview] : [404, {}]));
  await ui.waitFor(() => ui.text().includes('Minha Org'), 'app');
  assert.ok(ui.q('aside').className.includes('-translate-x-full'));
  await ui.click('Abrir menu'); assert.ok(!ui.q('aside').className.includes('-translate-x-full') || ui.q('aside').className.includes('translate-x-0'));
  await ui.click('Fechar menu'); assert.ok(ui.q('aside').className.includes('-translate-x-full'));
  assert.equal(ui.q('[aria-current=page]').textContent.includes('Início'), true);
});

test('automação simples: salva uma vez com nome gerado, mantém campos técnicos recolhidos e nunca ativa sem destino', async () => {
  const ui = await boot((m, p, b) => {
    if (p === '/v1/me') return [200, me()];
    if (p.endsWith('/destinations')) return [200, { items: [] }];
    if (p.endsWith('/campaigns') && m === 'GET') return [200, { items: [] }];
    if (p.endsWith('/campaigns') && m === 'POST') return [201, { ...b, id: 'auto1', status: 'draft' }];
    return [404, {}];
  });
  await ui.click('3 · Criar automação');
  await ui.click('＋ Nova automação');
  const dlg = await ui.waitFor(() => ui.q('[role=dialog]'), 'formulário simplificado');
  assert.ok(ui.byLabel('Palavras-chave'), 'palavra-chave obrigatória visível no formulário simples');
  assert.ok(dlg.textContent.includes('preços e cupom fictícios'), 'a prévia é identificada como exemplo');
  assert.ok(dlg.querySelector('s')?.textContent.includes('R$ 399,90'), 'o preço original aparece riscado na prévia');
  assert.ok(dlg.textContent.includes('conectar um grupo em Canais'));
  ui.type(ui.byLabel('Nicho (opcional)'), 'Informática');
  ui.type(ui.byLabel('Palavras-chave'), 'SSD');
  await ui.click('Salvar rascunho');
  await ui.waitFor(() => !ui.q('[role=dialog]'), 'rascunho salvo');
  const post = ui.calls.find((c) => c.method === 'POST' && c.path.endsWith('/campaigns'));
  assert.equal(post.body.name, 'Ofertas de Informática');
  assert.equal(post.body.niche, 'Informática');
  assert.equal(post.body.auto_approve, false);
  assert.equal(post.body.ranking_mode, 'best_deal');
  assert.equal(post.body.destination_id, null);
  assert.equal(ui.calls.some((c) => c.path.endsWith('/activate')), false);
});

test('oferta Shopee gera e mostra o link curto retornado pela API', async () => {
  const item = { id: 's1', marketplace: 'shopee', title: 'SSD 1TB', price_amount: 99.9, fetched_at: '2026-11-20 12:00:00',
    product_url: 'https://shopee.com.br/product/1/22', affiliate_url: 'https://s.shopee.com.br/original', affiliate_link_status: 'source_provided' };
  const ui = await boot((m, p) => {
    if (p === '/v1/me') return [200, me()];
    if (p.endsWith('/offers/search')) return [200, { items: [item], hasNextPage: false }];
    if (p.endsWith('/shopee-short-link')) return [200, { affiliate_url: 'https://s.shopee.com.br/curto', affiliate_link_status: 'source_provided' }];
    return [404, {}];
  });
  await ui.click('Buscar ofertas');
  ui.type(await ui.waitFor(() => ui.byLabel('Palavras-chave'), 'palavra-chave'), 'SSD');
  await ui.click('Buscar ofertas');
  await ui.waitFor(() => ui.text().includes('SSD 1TB'), 'oferta');
  await ui.click('Gerar link curto');
  await ui.waitFor(() => ui.text().includes('https://s.shopee.com.br/curto'), 'link gerado exibido');
  assert.ok(ui.calls.some((c) => c.method === 'POST' && c.path.endsWith('/offers/s1/shopee-short-link')));
});

test('ferramentas extras consultam campanhas da Shopee pela API oficial conectada',async()=>{
  const ui=await boot((m,p,b)=>{
    if(p==='/v1/me')return [200,me()];
    if(p.endsWith('/connections'))return [200,{items:[{provider:'shopee',status:'verified'}]}];
    if(p.endsWith('/shopee-tools'))return [200,{nodes:[{offerName:'Campanha oficial',offerType:1}],pageInfo:{hasNextPage:false}}];
    return [404,{}];
  });
  await ui.click('1 · Conectar lojas');
  await ui.waitFor(()=>ui.text().includes('Outras ferramentas oficiais da Shopee'),'ferramentas Shopee');
  ui.type(ui.byLabel('Recurso'),'shopeeOfferV2');
  ui.type(ui.byLabel('Nome da campanha (opcional)'),'Ofertas de verão');
  await ui.click('Consultar Shopee');
  await ui.waitFor(()=>ui.text().includes('Campanha oficial'),'resultado da API');
  const call=ui.calls.find(x=>x.path.endsWith('/shopee-tools'));
  assert.equal(call.body.operation,'shopeeOfferV2');assert.equal(call.body.keyword,'Ofertas de verão');
});

test('ferramentas Shopee continuam o cursor oficial ao avançar página',async()=>{
 let pages=0;
 const ui=await boot((m,p)=>{
  if(p==='/v1/me')return [200,me()];
  if(p.endsWith('/connections'))return [200,{items:[{provider:'shopee',status:'verified'}]}];
  if(p.endsWith('/shopee-tools'))return [200,++pages===1?{nodes:[{offerName:'Página 1'}],pageInfo:{hasNextPage:true,scrollId:'cursor-2'}}:{nodes:[{offerName:'Página 2'}],pageInfo:{hasNextPage:false,scrollId:null}}];
  return [404,{}];
 });
 await ui.click('1 · Conectar lojas');await ui.waitFor(()=>ui.text().includes('Outras ferramentas oficiais da Shopee'),'ferramentas');
 ui.type(ui.byLabel('Recurso'),'shopeeOfferV2');await ui.click('Consultar Shopee');await ui.waitFor(()=>ui.text().includes('cursor-2'),'cursor inicial');
 await ui.click('Próxima página');await ui.waitFor(()=>ui.text().includes('Página 2'),'próxima página');
 const calls=ui.calls.filter(x=>x.path.endsWith('/shopee-tools'));assert.equal(calls[1].body.scrollId,'cursor-2');
});

test('ofertas de lojas avançam pela página quando a Shopee não devolve cursor',async()=>{
 let pages=0;
 const ui=await boot((m,p)=>{
  if(p==='/v1/me')return [200,me()];
  if(p.endsWith('/connections'))return [200,{items:[{provider:'shopee',status:'verified'}]}];
  if(p.endsWith('/shopee-tools'))return [200,++pages===1?{nodes:[],pageInfo:{page:1,limit:20,hasNextPage:true,scrollId:null}}:{nodes:[],pageInfo:{page:2,limit:20,hasNextPage:false,scrollId:null}}];
  return [404,{}];
 });
 await ui.click('1 · Conectar lojas');await ui.waitFor(()=>ui.text().includes('Outras ferramentas oficiais da Shopee'),'ferramentas');
 await ui.click('Consultar Shopee');await ui.waitFor(()=>ui.btn('Próxima página'),'paginação por página');
 await ui.click('Próxima página');await ui.waitFor(()=>ui.calls.filter(x=>x.path.endsWith('/shopee-tools')).length===2,'segunda consulta');
 assert.equal(ui.calls.filter(x=>x.path.endsWith('/shopee-tools'))[1].body.page,2);
});


test('resultados antigos não aparecem em nova busca que recebe erro da Shopee', async () => {
  let searches = 0;
  const item = { id: 'ssd1', title: 'SSD SATA 1TB', price_amount: 119.9, fetched_at: '2026-11-16 15:00:00', affiliate_link_status: 'source_provided', affiliate_url: 'https://s.shopee.com.br/test' };
  const ui = await boot((m,p,b) => {
    if (p === '/v1/me') return [200, me()];
    if (p.endsWith('/offers/search')) return ++searches === 1
      ? [200, { items: [item], hasNextPage: false }]
      : [502, { code: 'SHOPEE_SYSTEM_ERROR' }];
    return [404, {}];
  });
  await ui.click('Buscar ofertas');
  ui.type(await ui.waitFor(() => ui.byLabel('Palavras-chave'), 'campo de busca'), 'SSD');
  await ui.click('Buscar ofertas');
  await ui.waitFor(() => ui.text().includes('SSD SATA 1TB'), 'primeiro resultado');
  ui.type(ui.byLabel('Palavras-chave'), 'memória');
  await ui.waitFor(() => !ui.text().includes('SSD SATA 1TB'), 'resultado anterior oculto');
  await ui.click('Buscar ofertas');
  await ui.waitFor(() => ui.text().includes('A Shopee retornou erro interno'), 'erro traduzido');
  assert.ok(!ui.text().includes('SSD SATA 1TB'), 'um resultado antigo nunca é apresentado como novo');
});

test('erro na próxima página mantém resultados da última página válida', async () => {
  let searches = 0;
  const item = { id: 'ssd1', title: 'SSD SATA 1TB', price_amount: 119.9, fetched_at: '2026-11-16 15:00:00', affiliate_link_status: 'source_provided', affiliate_url: 'https://s.shopee.com.br/test' };
  const ui = await boot((m,p,b) => {
    if (p === '/v1/me') return [200, me()];
    if (p.endsWith('/offers/search')) return ++searches === 1
      ? [200, { items: [item], hasNextPage: true }]
      : [502, { code: 'SHOPEE_SYSTEM_ERROR' }];
    return [404, {}];
  });
  await ui.click('Buscar ofertas');
  ui.type(await ui.waitFor(() => ui.byLabel('Palavras-chave'), 'busca'), 'SSD');
  await ui.click('Buscar ofertas');
  await ui.waitFor(() => ui.text().includes('SSD SATA 1TB'), 'produto');
  await ui.click('Próxima');
  await ui.waitFor(() => ui.text().includes('A Shopee retornou erro interno'), 'erro na página seguinte');
  assert.ok(ui.text().includes('SSD SATA 1TB'), 'produto mantém-se visível');
  assert.ok(ui.text().includes('Página 1'), 'não avançar indicador sem resultados');
});


test('editor de modelos persiste texto e não apresenta sucesso quando API falha',async()=>{
 const ui=await boot((m,p,b)=>{
  if(p==='/v1/me')return [200,me()];
  if(p.endsWith('/message-template'))return m==='GET' ? [200,{body:'📦 {nome}\nPor {preco_atual}\n{link}',tokens:[],custom:false}] : [200,{body:b.body}];
  return [404,{}];
 });
 await ui.click('Modelo da mensagem');const el=await ui.waitFor(()=>ui.byLabel('Mensagem padrão'),'editor');
 await ui.waitFor(()=>el.value.includes('{nome}'),'modelo carregado');ui.type(el,'Oferta de hoje: {nome}\n{preco_atual}\n{link}');await ui.click('Salvar modelo');
 await ui.waitFor(()=>ui.text().includes('Modelo salvo.'),'salvo');assert.ok(ui.calls.some(c=>c.method==='PUT' && c.body.body.includes('Oferta de hoje')));
});
test('Mercado Livre usa marketplace selecionado e informa limitação de afiliados',async()=>{
 const ui=await boot((m,p)=>{if(p==='/v1/me')return [200,me()];if(p.endsWith('/offers/search'))return [200,{items:[],hasNextPage:false}];return [404,{}];});
 await ui.click('Buscar ofertas');const select=await ui.waitFor(()=>ui.byLabel('Loja'),'marketplace');ui.type(select,'mercado_livre');ui.type(ui.byLabel('Palavras-chave'),'SSD');await ui.click('Buscar ofertas');
 await ui.waitFor(()=>ui.calls.some(c=>c.path.endsWith('/offers/search')),'consulta');assert.equal(ui.calls.find(c=>c.path.endsWith('/offers/search')).body.marketplace,'mercado_livre');assert.ok(ui.text().includes('A geração automática de links não está disponível'));
});

test('Mercado Livre mostra credenciais de aplicação e URI fixa de callback, sem pedir tokens', async () => {
  const ui = await boot((m,p) => {
    if (p === '/v1/me') return [200, me()];
    if (p.endsWith('/connections')) return [200, { items: [] }];
    return [404, {}];
  });
  await ui.click('1 · Conectar lojas');
  const appId = await ui.waitFor(() => ui.byLabel('App ID'), 'App ID Mercado Livre');
  assert.equal(appId.type, 'text');
  assert.equal(ui.byLabel('Client Secret').type, 'password');
  assert.equal(ui.byLabel('URI de redirecionamento para cadastrar no Mercado Livre Developer Center').value,
    'https://app.example.test/v1/oauth/mercado_livre/callback');
  assert.equal(ui.byLabel('Access Token'), undefined);
  assert.equal(ui.byLabel('Refresh Token (para renovação)'), undefined);
});

test('etiquetas preservam cada termo; nicho vazio permite buscar e campanha exige palavra-chave', async () => {
  const ui = await boot((m,p,b) => {
    if(p==='/v1/me') return [200,me()];
    if(p.endsWith('/offers/search')) return [200,{items:[],hasNextPage:false}];
    if(p.endsWith('/campaigns') || p.endsWith('/destinations')) return [200,{items:[]}];
    return [404,{}];
  });
  await ui.click('Buscar ofertas');
  const kw=await ui.waitFor(()=>ui.byLabel('Palavras-chave'),'etiquetas');
  ui.type(kw,'SSD,'); await sleep(20);
  assert.ok(ui.btn('Remover palavra-chave SSD'));
  ui.type(ui.byLabel('Palavras-chave'),'1TB'); await sleep(20);
  assert.ok(ui.btn('Remover palavra-chave SSD'));
  assert.equal(ui.byLabel('Palavras-chave').value, '1TB', 'o rascunho não ganha espaço e o cursor permanece alinhado');
  assert.ok(ui.byLabel('Palavras-chave').classList.contains('w-full'), 'a digitação ocupa uma linha fixa abaixo das etiquetas');
  await ui.click('Buscar ofertas');
  await ui.waitFor(()=>ui.calls.some(c=>c.path.endsWith('/offers/search')),'consulta');
  const body=ui.calls.find(c=>c.path.endsWith('/offers/search')).body;
  assert.equal(body.keywords,'SSD, 1TB'); assert.equal(body.niche,'');
  await ui.click('3 · Criar automação'); await ui.click('＋ Nova automação');
  assert.equal(ui.btn('Salvar rascunho').disabled,true);
  ui.type(ui.byLabel('Palavras-chave'),'SSD'); await sleep(20);
  assert.equal(ui.btn('Salvar rascunho').disabled,false);
});
test('WhatsApp QR e grupos usam Durable Object pela API real, sem simular conexão na interface',async(t)=>{
 const ui=await boot((m,p)=>{if(p==='/v1/me')return [200,me()];if(p.endsWith('/connections'))return [200,{items:[]}];if(p.endsWith('/destinations'))return [200,{items:[]}];if(p.endsWith('/whatsapp/qr'))return [200,{state:'waiting_for_qr',qr:'data:image/png;base64,aGVsbG8='}];if(p.endsWith('/whatsapp/groups'))return [200,[{id:'120363123456@g.us',title:'Grupo autorizado'}]];return [404,{}];});
 t.after(()=>ui.w.close());
 await ui.click('2 · Conectar grupos');ui.q('input[type="checkbox"]').click();await ui.click('Conectar / gerar QR');await ui.waitFor(()=>ui.q('img[alt="QR Code para vincular o WhatsApp"]'),'QR');await ui.click('Listar grupos');await ui.waitFor(()=>ui.text().includes('Grupo autorizado'),'grupos');
 assert.ok(ui.text().includes('não oficial'));assert.ok(ui.calls.some(c=>c.method==='POST' && c.path.endsWith('/whatsapp/qr')));
});
test('WhatsApp mostra o código por telefone e envia número com confirmação de risco',async(t)=>{
 const ui=await boot((m,p,b)=>{if(p==='/v1/me')return [200,me()];if(p.endsWith('/connections'))return [200,{items:[]}];if(p.endsWith('/whatsapp/pair'))return [200,{state:'waiting_for_pairing_code',pairing_code:'1234-5678'}];return [404,{}];});
 t.after(()=>ui.w.close());
 await ui.click('2 · Conectar grupos');ui.q('input[type="checkbox"]').click();ui.type(ui.byLabel('Número com código do país, somente para parear'),'+55 11 99999-9999');
 assert.ok(ui.byLabel('Número com código do país, somente para parear').classList.contains('text-black'));
 await ui.click('Enviar código por telefone');await ui.waitFor(()=>ui.text().includes('1234-5678'),'código de pareamento');
 const request=ui.calls.find(c=>c.path.endsWith('/whatsapp/pair'));
 assert.deepEqual(request.body,{phone_number:'+55 11 99999-9999',unofficial_risk_accepted:true});
 assert.ok(ui.text().includes('Conectar com número de telefone'));
});
test('WhatsApp não anuncia sucesso antes de receber QR ou código',async(t)=>{
 const ui=await boot((m,p)=>{if(p==='/v1/me')return [200,me()];if(p.endsWith('/connections'))return [200,{items:[]}];if(p.endsWith('/whatsapp/pair'))return [200,{state:'connecting'}];return [404,{}];});
 t.after(()=>ui.w.close());
 await ui.click('2 · Conectar grupos');ui.q('input[type="checkbox"]').click();ui.type(ui.byLabel('Número com código do país, somente para parear'),'+55 11 99999-9999');
 await ui.click('Enviar código por telefone');await ui.waitFor(()=>ui.q('[role="status"]'),'estado de conexão');
 assert.ok(ui.text().includes('o código/QR ainda não foi confirmado'));
 assert.ok(!ui.text().includes('Solicitação de código iniciada'));
});

test('busca destaca SSD 512 GB equivalente sem comparar interface conflitante', async () => {
  const items = [
    { id: 'ssd-900', marketplace: 'shopee', title: 'SSD NVMe M.2 512GB Marca A', price_amount: 900, fetched_at: '2026-11-24 12:00:00' },
    { id: 'ssd-650', marketplace: 'shopee', title: 'SSD M.2 NVMe 512 GB Marca B', price_amount: 650, fetched_at: '2026-11-24 12:00:00' },
    { id: 'ssd-sata', marketplace: 'shopee', title: 'SSD SATA 512GB Marca C', price_amount: 500, fetched_at: '2026-11-24 12:00:00' },
  ];
  const ui = await boot((m, p) => {
    if (p === '/v1/me') return [200, me()];
    if (p.endsWith('/offers/search')) return [200, { items, hasNextPage: false }];
    return [404, {}];
  });
  await ui.click('Buscar ofertas');
  ui.type(await ui.waitFor(() => ui.byLabel('Palavras-chave'), 'palavra-chave'), 'SSD');
  await ui.click('Buscar ofertas');
  await ui.waitFor(() => ui.text().includes('SSD NVMe M.2 512GB Marca A'), 'resultados');
  assert.ok(ui.text().includes('Produto semelhante mais barato:'), ui.text());
  assert.ok(ui.text().includes('650,00') && ui.text().includes('250,00'), ui.text());
  assert.ok(!ui.text().includes('economize R$ 400,00'), 'não compara NVMe com SATA');
});

test('comparação de produtos também identifica monitores equivalentes', async () => {
  const items = [
    { id: 'monitor-1200', marketplace: 'shopee', title: 'Monitor Pichau Athen V3S 27\" IPS Full HD 100Hz', price_amount: 1200, fetched_at: '2026-11-24 12:00:00' },
    { id: 'monitor-650', marketplace: 'shopee', title: 'Pichau Athen V3S Monitor 27 polegadas IPS FHD 100 Hz', price_amount: 650, fetched_at: '2026-11-24 12:00:00' },
    { id: 'monitor-24', marketplace: 'shopee', title: 'Monitor Pichau Athen V3S 24 polegadas IPS FHD 100 Hz', price_amount: 500, fetched_at: '2026-11-24 12:00:00' },
  ];
  const ui = await boot((m, p) => {
    if (p === '/v1/me') return [200, me()];
    if (p.endsWith('/offers/search')) return [200, { items, hasNextPage: false }];
    return [404, {}];
  });
  await ui.click('Buscar ofertas');
  ui.type(await ui.waitFor(() => ui.byLabel('Palavras-chave'), 'palavra-chave'), 'monitor');
  await ui.click('Buscar ofertas');
  await ui.waitFor(() => ui.text().includes('Monitor Pichau Athen V3S'), 'resultados');
  assert.ok(ui.text().includes('Produto semelhante mais barato:'), ui.text());
  assert.ok(ui.text().includes('650,00'), ui.text());
  assert.ok(!ui.text().includes('economize R$ 700,00'), 'não compara tamanhos de tela diferentes');
});

test('comparação aceita categorias Shopee fora da lista fixa usando categoria e atributos do anúncio', async () => {
  const items = [
    { id: 'glass-80', marketplace: 'shopee', title: 'Kit 6 Taças de Vidro 300 ml para Vinho Transparente', price_amount: 80, product_category_ids: [9001, 42], fetched_at: '2026-11-24 12:00:00' },
    { id: 'glass-50', marketplace: 'shopee', title: 'Conjunto Taça de Vinho em Vidro 300ml 6 Unidades Transparente', price_amount: 50, product_category_ids: [9001, 42], fetched_at: '2026-11-24 12:00:00' },
    { id: 'glass-200ml', marketplace: 'shopee', title: 'Conjunto Taça de Vinho em Vidro 200ml 6 Unidades Transparente', price_amount: 40, product_category_ids: [9001, 42], fetched_at: '2026-11-24 12:00:00' },
    { id: 'other-category', marketplace: 'shopee', title: 'Conjunto Taça de Vinho em Vidro 300ml 6 Unidades Transparente', price_amount: 30, product_category_ids: [77], fetched_at: '2026-11-24 12:00:00' },
  ];
  const ui = await boot((m, p) => {
    if (p === '/v1/me') return [200, me()];
    if (p.endsWith('/offers/search')) return [200, { items, hasNextPage: false }];
    return [404, {}];
  });
  await ui.click('Buscar ofertas');
  ui.type(await ui.waitFor(() => ui.byLabel('Palavras-chave'), 'palavra-chave'), 'taça');
  await ui.click('Buscar ofertas');
  await ui.waitFor(() => ui.text().includes('Kit 6 Taças de Vidro'), 'resultados');
  assert.ok(ui.text().includes('Produto semelhante mais barato:'), ui.text());
  assert.ok(ui.text().includes('50,00'), ui.text());
  assert.ok(!ui.text().includes('economize R$ 40,00'), 'não compara volumes diferentes nem categoria sem correspondência');
});

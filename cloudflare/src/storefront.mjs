import { requireRole } from './guards.mjs';
import { fail } from './errors.mjs';
import { isAllowedUrl, linkKindFor } from './urls.mjs';
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function settings(db,identity,org,input) {
 await requireRole(db,identity,org,input ? 'owner' : undefined);
 if(input) {
  if(typeof input.enabled!=='boolean'||typeof input.title!=='string'||!input.title.trim()||input.title.length>80) fail('INVALID_STOREFRONT',400);
  await db.prepare("INSERT INTO storefront_settings(organization_id,enabled,title) VALUES(?,?,?) ON CONFLICT(organization_id) DO UPDATE SET enabled=excluded.enabled,title=excluded.title,updated_at=CURRENT_TIMESTAMP").bind(org,Number(input.enabled),input.title.trim()).run();
 }
 return await db.prepare('SELECT enabled,title FROM storefront_settings WHERE organization_id=?').bind(org).first() ?? {enabled:0,title:'Achadinhos'};
}
export async function saveContent(db,identity,org,id,input) {
 await requireRole(db,identity,org,'owner');
 if(typeof input?.description!=='string'||input.description.length>10000) fail('INVALID_CONTENT',400);
 const video=input.video_url?.trim()||null;
 if(video) {let u;try {u=new URL(video);}catch{fail('INVALID_VIDEO',400);}if(u.protocol!=='https:'||u.username||u.password||!['youtube.com','www.youtube.com','youtu.be'].includes(u.hostname))fail('INVALID_VIDEO',400);}
 if(!await db.prepare('SELECT id FROM offers WHERE organization_id=? AND id=?').bind(org,id).first()) fail('NOT_FOUND',404);
 await db.prepare('INSERT INTO storefront_content(organization_id,offer_id,description,video_url) VALUES(?,?,?,?) ON CONFLICT(organization_id,offer_id) DO UPDATE SET description=excluded.description,video_url=excluded.video_url').bind(org,id,input.description,video).run();
 return {saved:true};
}
export async function publicStore(request,env,now) {
 if(request.method!=='GET'&&request.method!=='HEAD') return new Response('Método indisponível',{status:405});
 const url=new URL(request.url), match=/^\/achados\/([^/]+)(?:\/produto\/([^/]+))?$/.exec(url.pathname);
 if(!match) return new Response('Não encontrado',{status:404});
 const org=match[1],id=match[2];
 const config=await env.DB.prepare('SELECT title FROM storefront_settings WHERE organization_id=? AND enabled=1').bind(org).first();
 if(!config) return new Response('Vitrine indisponível',{status:404});
 const rows=await env.DB.prepare(`SELECT o.id,o.title,o.marketplace,o.price_amount,o.currency,o.image_url,o.affiliate_url,o.affiliate_link_status,o.fetched_at,s.description,s.video_url
 FROM offers o LEFT JOIN storefront_content s ON s.organization_id=o.organization_id AND s.offer_id=o.id
 WHERE o.organization_id=? AND julianday(o.fetched_at)>=julianday(?) AND o.currency='BRL'
 AND EXISTS(SELECT 1 FROM publication_jobs j WHERE j.organization_id=o.organization_id AND j.offer_id=o.id AND j.status='sent')
 ${id?'AND o.id=?':''} ORDER BY o.fetched_at DESC LIMIT 200`).bind(org,new Date(now.getTime()-86400000).toISOString().replace('T',' ').slice(0,19),...(id?[id]:[])).all();
 const q=(url.searchParams.get('q')||'').toLocaleLowerCase('pt-BR'), market=url.searchParams.get('loja')||'';
 let items=rows.results.filter(o=>['source_provided','user_authorized'].includes(o.affiliate_link_status)&&isAllowedUrl(o.affiliate_url,linkKindFor(o.marketplace))&&Number.isFinite(o.price_amount)&&o.price_amount>0&&(!market||o.marketplace===market)&&(!q||o.title.toLocaleLowerCase('pt-BR').includes(q)));
 if(url.searchParams.get('ordem')==='preco')items.sort((a,b)=>a.price_amount-b.price_amount);
 if(id&&!items.length)return new Response('Oferta indisponível ou expirada',{status:404});
 const base='/achados/'+encodeURIComponent(org);
 const money=n=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n);
 const names={shopee:'Shopee',mercado_livre:'Mercado Livre',aliexpress:'AliExpress'};
 const html=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(id?items[0].title:config.title)}</title><link rel="stylesheet" href="${base}?asset=style"><body><header><div class="wrap"><a class="brand" href="${base}">✦ ${esc(config.title)}</a><span>Escolhas que valem a descoberta</span><form><input name="q" value="${esc(q)}" placeholder="O que você procura?" aria-label="Buscar produtos"><button>Buscar</button></form></div></header><main class="wrap">${!id?`<section class="hero"><p>SEU PRÓXIMO ACHADO ESTÁ AQUI</p><h1>Pequenos preços.<br>Grandes descobertas.</h1><p>Ofertas selecionadas em diferentes lojas, reunidas para você.</p></section><form class="filters"><input type="hidden" name="q" value="${esc(q)}"><select name="loja" aria-label="Loja"><option value="">Todas as lojas</option>${Object.entries(names).map(([k,v])=>`<option value="${k}" ${market===k?'selected':''}>${v}</option>`).join('')}</select><select name="ordem" aria-label="Ordenação"><option value="">Mais recentes</option><option value="preco" ${url.searchParams.get('ordem')==='preco'?'selected':''}>Menor preço</option></select><button>Filtrar</button></form><h2>Achadinhos recentes</h2>`:`<p><a href="${base}">Todos os achadinhos</a></p>`}<div class="${id?'detail':'grid'}">${items.map(o=>{const imageKind=o.marketplace==='mercado_livre'?'ml_image':o.marketplace==='aliexpress'?'ae_image':'shopee_image';return `<article>${isAllowedUrl(o.image_url,imageKind)?`<a href="${base}/produto/${encodeURIComponent(o.id)}"><img src="${esc(o.image_url)}" alt="${esc(o.title)}" loading="lazy"></a>`:''}<div class="body"><small>${esc(names[o.marketplace]||o.marketplace)} · Publicidade</small><h${id?'1':'3'}><a href="${base}/produto/${encodeURIComponent(o.id)}">${esc(o.title)}</a></h${id?'1':'3'}><strong>${money(o.price_amount)}</strong>${id?`<p class="description">${esc(o.description||'Consulte na loja as especificações, variações e condições deste produto.')}</p>${o.video_url?`<p><a href="${esc(o.video_url)}" target="_blank" rel="noopener noreferrer">Assistir ao vídeo do produto</a></p>`:''}`:''}<a class="buy" href="${esc(o.affiliate_url)}" target="_blank" rel="sponsored noopener noreferrer">Comprar na ${esc(names[o.marketplace]||'loja')}</a><small>Preço consultado em ${esc(o.fetched_at)}. Confira frete, variação e preço final na loja.</small></div></article>`;}).join('')||'<p>Nenhuma oferta disponível agora. Volte em breve.</p>'}</div><footer>Ao comprar pelos links, podemos receber comissão. A compra, entrega e atendimento são realizados pela loja anunciada.</footer></main></body></html>`;
 const headers={'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; style-src 'self'; img-src https:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
 if(url.searchParams.get('asset')==='style')return new Response(request.method==='HEAD'?null:STYLE,{headers:{...headers,'content-type':'text/css; charset=utf-8'}});
 return new Response(request.method==='HEAD'?null:html,{headers});
}
const STYLE=`*{box-sizing:border-box}body{margin:0;background:#f6f6f8;color:#242327;font:16px system-ui,sans-serif}a{color:inherit;text-decoration:none}header{background:#ed4b2e;color:white;padding:24px 0}.wrap{max-width:1200px;margin:auto;padding:0 24px}header .wrap{display:flex;align-items:center;gap:24px;flex-wrap:wrap}.brand{font-weight:850;font-size:26px}header span{font-size:14px}form{display:flex;gap:10px;flex-wrap:wrap}header form{flex:1;min-width:250px}input{flex:1;min-width:140px}input,select,button{font:inherit;border:1px solid #ddd;border-radius:8px;padding:12px}button{background:#29232c;color:white;border:0;cursor:pointer}.hero{margin:28px 0;background:#ffe5d9;border-radius:20px;padding:36px;color:#7c2b20}.hero h1{font-size:clamp(32px,5vw,54px);letter-spacing:-2px;line-height:1.1;margin:15px 0}.hero p:first-child{font-size:13px;letter-spacing:2px;font-weight:700}.filters{margin:24px 0}.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px}article{background:white;border:1px solid #eee;border-radius:14px;overflow:hidden}article img{width:100%;height:220px;object-fit:contain;padding:16px;background:white}.body{padding:18px}h3{font-size:16px;line-height:1.5;min-height:72px}strong{display:block;font-size:26px;color:#de4227;margin:14px 0}small{display:block;font-size:13px;color:#6d6871;line-height:1.6}.buy{display:block;background:#ed4b2e;color:white;padding:13px;text-align:center;border-radius:8px;margin:18px 0;font-weight:700}.detail article{display:grid;grid-template-columns:1fr 1fr}.detail img{height:480px}.description{white-space:pre-wrap;line-height:1.7}footer{padding:48px 0;color:#6d6871;font-size:14px;line-height:1.7}@media(max-width:900px){.grid{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:650px){.wrap{padding:0 14px}.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}article img{height:170px}.body{padding:12px}.buy{font-size:14px}strong{font-size:23px}.detail article{display:block}.detail img{height:300px}header span{display:none}.hero{padding:25px}}`;

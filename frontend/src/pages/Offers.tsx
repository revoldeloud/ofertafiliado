import { useState } from 'react';
import type { Campaign, Ctx, Destination, Offer } from '../types';
import { api } from '../api';
import { useResource } from '../hooks';
import { Heading, Card, Btn, Empty, Field, Modal, Notice, Badge, inputClass, useAction } from '../ui';
import { fmtBRL, fmtDate } from '../messages';
import { KeywordInput } from '../KeywordInput';

function Enqueue({ offer, ctx, close, done }: { offer: Offer; ctx: Ctx; close: () => void; done: () => void }) {
  const camps = useResource<{ items: Campaign[] }>(`${ctx.base}/campaigns`), dests = useResource<{ items: Destination[] }>(`${ctx.base}/destinations`);
  const [camp, setCamp] = useState(''), [dest, setDest] = useState('');
  const act = useAction();
  const usable = (camps.data?.items ?? []).filter((c) => c.status !== 'paused'), ok = (dests.data?.items ?? []).filter((d) => d.enabled === 1);
  return <Modal title="Enfileirar publicação" close={close}>
    <p className="mb-4 text-xs text-slate-400">{offer.title}</p>
    {act.error && <Notice kind="error">{act.error}</Notice>}
    <div className="space-y-4">
      <Field label="Campanha"><select className={inputClass} value={camp} onChange={(e) => setCamp(e.target.value)}><option value="">Selecione</option>{usable.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <Field label="Destino"><select className={inputClass} value={dest} onChange={(e) => setDest(e.target.value)}><option value="">Selecione</option>{ok.map((d) => <option key={d.id} value={d.id}>{d.title ?? d.external_id}</option>)}</select></Field>
      <p className="text-[10px] text-slate-500">A publicação ficará aguardando aprovação na aba Publicações.</p>
      <div className="flex justify-end gap-2"><Btn onClick={close}>Cancelar</Btn><Btn kind="primary" disabled={!camp || !dest} busy={act.busy} onClick={() => act.run(async () => { await api('POST', `${ctx.base}/publications`, { campaign_id: camp, destination_id: dest, offer_id: offer.id }); done(); })}>Enfileirar</Btn></div>
    </div>
  </Modal>;
}
const PRODUCT_FAMILIES: [string, RegExp][] = [
  ['ssd', /\bssd\b|solid state/i], ['hd', /\bhdd\b|hard drive|disco rigido/i],
  ['ram', /\b(?:memoria ram|ram|ddr[3-5])\b/i], ['monitor', /\bmonitor(?: gamer)?\b/i],
  ['tv', /\b(?:smart tv|televis[aã]o|tv)\b/i], ['notebook', /\b(?:notebook|laptop)\b/i],
  ['phone', /\b(?:smartphone|celular|iphone|galaxy|redmi|poco)\b/i], ['tablet', /\btablet\b|ipad/i],
  ['gpu', /\b(?:placa de video|placa grafica|geforce|radeon|rtx|gtx)\b/i], ['cpu', /\b(?:processador|ryzen|core i[3579]|intel core)\b/i],
  ['keyboard', /\b(?:teclado|keyboard)\b/i], ['mouse', /\bmouse\b/i], ['headset', /\b(?:headset|fone de ouvido|earbuds)\b/i],
  ['printer', /\b(?:impressora|printer)\b/i], ['chair', /\b(?:cadeira gamer|cadeira de escritorio)\b/i],
  ['airfryer', /\b(?:air fryer|airfryer|fritadeira sem oleo)\b/i], ['blender', /\b(?:liquidificador|mixer)\b/i],
  ['refrigerator', /\b(?:geladeira|refrigerador)\b/i], ['washer', /\b(?:lavadora|maquina de lavar)\b/i],
  ['shoe', /\b(?:tenis|sapato|bota)\b/i], ['vacuum', /\b(?:aspirador|robo aspirador)\b/i],
];
function normalizedProductTokens(title: string) {
  const normalized = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/full\s*hd/g, 'fhd').replace(/\b(\d+)\s*gb\b/g, '$1gb').replace(/\b(\d+)\s*tb\b/g, '$1tb')
    .replace(/\b(\d+)\s*hz\b/g, '$1hz').replace(/\b(\d+(?:[.,]\d+)?)\s*(?:polegadas|pol|inches|inch|")/g, '$1in');
  return normalized.match(/[a-z]+[a-z0-9]*|\d+(?:[.,]\d+)?(?:gb|tb|hz|in|w|l|ml|kg|mm|cm)?/g)?.filter(t => !['de','da','do','com','para','e','o','a','novo','original','oferta','promocao','preco','gamer'].includes(t)) ?? [];
}
function productProfile(title: string) {
  const tokens = normalizedProductTokens(title);
  const family = PRODUCT_FAMILIES.find(([, pattern]) => pattern.test(title))?.[0] ?? null;
  const first = (pattern: RegExp) => title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(pattern)?.[0] ?? null;
  const capacityMatch = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/\b(\d+(?:[.,]\d+)?)\s*(tb|gb|mb)\b/);
  const capacityFactor = capacityMatch?.[2] === 'tb' ? 1024 : capacityMatch?.[2] === 'mb' ? 1 / 1024 : 1;
  const capacity = capacityMatch ? String(Number(capacityMatch[1].replace(',', '.')) * capacityFactor) + 'gb' : null;
  const screenMatch = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/\b(\d+(?:[.,]\d+)?)\s*(?:in|inch|inches|pol|polegadas|")/);
  const screen = screenMatch ? String(Number(screenMatch[1].replace(',', '.'))) + 'in' : null;
  const generation = first(/\bddr[3-5]\b/);
  const interfaceType = first(/\b(?:nvme|sata|pcie[34])\b/);
  const form = first(/\b(?:m\.2|2\.5)\b/);
  const resolution = first(/\b(?:[0-9]{3,4}\s*x\s*[0-9]{3,4}|8k|4k|uhd|fhd|qhd)\b/);
  const power = first(/\b\d+\s*w\b/);
  const core = family === 'ssd' || family === 'hd' || family === 'ram' ? capacity
    : family === 'monitor' || family === 'tv' ? screen
    : family === 'phone' || family === 'tablet' || family === 'gpu' || family === 'cpu' || family === 'notebook'
      ? tokens.find(t => /[a-z]+\d+|\d+[a-z]+/.test(t)) ?? null
      : capacity ?? screen ?? generation ?? power;
  return { tokens: new Set(tokens), family, capacity, screen, generation, interfaceType, form, resolution, power, core };
}
function comparableProducts(a: Offer, b: Offer) {
  if (a.id === b.id || a.marketplace !== b.marketplace) return false;
  const left = productProfile(a.title), right = productProfile(b.title);
  if (left.family && right.family && left.family !== right.family) return false;
  for (const key of ['capacity', 'screen', 'generation', 'interfaceType', 'form', 'resolution', 'power'] as const) {
    if (left[key] && right[key] && left[key] !== right[key]) return false;
  }
  const family = left.family ?? right.family;
  const common = [...left.tokens].filter(token => right.tokens.has(token)).length;
  const union = new Set([...left.tokens, ...right.tokens]).size;
  const overlap = union ? common / union : 0;
  if (!family) return left.tokens.size >= 4 && right.tokens.size >= 4 && overlap >= 0.72;
  return Boolean(left.core && right.core && left.core === right.core && overlap >= 0.38);
}
function cheapestComparable(offer: Offer, offers: Offer[]) {
  return offers.filter((candidate) => comparableProducts(offer, candidate)).sort((a, b) => a.price_amount - b.price_amount)[0] ?? null;
}
function shareOffer(offer: Offer) {
  const old = offer.previous_price_amount != null && offer.previous_price_amount > offer.price_amount && offer.previous_price_observed_at ? 'De: ' + fmtBRL(offer.previous_price_amount) + '\n' : '';
  const coupon = offer.coupon_code ? '🎟️ Cupom: ' + offer.coupon_code + '\n' : '';
  const text = offer.title + '\n\n' + old + '💥Por: ' + fmtBRL(offer.price_amount) + '\n\n📦 Compre aqui:\n' + (offer.affiliate_url ?? '') + '\n' + (coupon ? '\n' + coupon : '') + '\n#publicidade';
  if (navigator.share) {
    void navigator.share({ title: offer.title, text }).catch(() => {});
    return;
  }
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener,noreferrer');
}
export default function Offers({ ctx }: { ctx: Ctx }) {
  const [marketplace,setMarketplace] = useState('shopee');
  const [form, setForm] = useState({ niche: '', keywords: '', min_price: '', max_price: '', min_discount: '', min_commission: '', min_rating: '' });
  const [rankingMode,setRankingMode] = useState<'best_deal'|'lowest_price'>('best_deal');
  const [advanced,setAdvanced] = useState({category_id:'',list_type:'',match_id:'',item_id:'',shop_id:'',sort_type:'',is_ams_offer:false,is_key_seller:false});
  const [resultPage, setResultPage] = useState(1), [hasNext, setHasNext] = useState(false);
  const [found, setFound] = useState<Offer[] | null>(null);
  const [target, setTarget] = useState<Offer | null>(null);
  const [msg, setMsg] = useState('');
  const act = useAction();
  const list = found ?? [];
  const reset = () => { setFound(null); setHasNext(false); setResultPage(1); act.clear(); };
  const search = (page = 1) => {
    // Starting a new query clears unrelated saved/previous offers.
    // Pagination failures still preserve the last successful page.
    if (page === 1) { setFound([]); setHasNext(false); setResultPage(1); }
    void act.run(async () => {
      const query:Record<string,unknown>={ marketplace, mode: 'search', niche:form.niche, keywords:form.keywords, ranking_mode:rankingMode, limit: 20, page };
      for(const key of ['min_price','max_price','min_discount','min_commission','min_rating'] as const)if(form[key]!=='')query[key]=key==='min_commission'?Number(form[key])/100:Number(form[key]);
      if(marketplace==='shopee'){
        if(advanced.category_id)query.category_id=advanced.category_id;
        for(const key of ['list_type','match_id','item_id','shop_id','sort_type'] as const){const value=advanced[key];if(value!=='')query[key]=Number(value);}
        if(advanced.is_ams_offer)query.is_ams_offer=true;
        if(advanced.is_key_seller)query.is_key_seller=true;
      }
      const r = await api<{ items: Offer[]; hasNextPage: boolean }>('POST', `${ctx.base}/offers/search`, query);
      setFound(r.items);
      setResultPage(page);
      setHasNext(r.hasNextPage);
    });
  };
  return <>
    <Heading eyebrow="OPERAÇÃO / OFERTAS" title="Descoberta de ofertas" text="Resultados das APIs dos marketplaces, com origem e horário da coleta. Nada é estimado ou inventado." />
    <Card className="mt-6">
      <h2 className="text-sm font-semibold">Encontre produtos</h2><p className="mt-1 text-xs text-slate-400">Escolha a loja e digite o que procura. Esta busca não altera suas automações.</p>
      <form className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(140px,1fr)_minmax(140px,1fr)_minmax(220px,2fr)_auto] lg:items-end" onSubmit={(e) => { e.preventDefault(); search(); }}>
        <Field label="Loja"><select className={inputClass} value={marketplace} onChange={e=>{setMarketplace(e.target.value);reset();}}><option value="shopee">Shopee</option><option value="mercado_livre">Mercado Livre</option></select></Field>
        <Field label="Nicho (opcional)"><input className={inputClass} value={form.niche} onChange={(e) => { setForm({ ...form, niche: e.target.value }); reset(); }} placeholder="Ex.: cozinha" /></Field>
        <Field label="Palavras-chave"><KeywordInput value={form.keywords} onChange={keywords=>{setForm(prev=>({...prev,keywords}));reset();}} placeholder="Ex.: panela antiaderente" /></Field>
        <Btn type="submit" kind="primary" busy={act.busy} disabled={!ctx.canWrite || form.keywords.split(',').every(k=>k.trim().length<2)}>Buscar ofertas</Btn>
      </form>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Field label="Priorizar"><select className={inputClass} value={rankingMode} onChange={e=>{setRankingMode(e.target.value as typeof rankingMode);reset();}}><option value="best_deal">Melhor oferta</option><option value="lowest_price">Menor preço</option></select></Field>
        <Field label="Preço mín. (R$)"><input className={inputClass} inputMode="decimal" value={form.min_price} onChange={e=>{setForm(v=>({...v,min_price:e.target.value}));reset();}} /></Field>
        <Field label="Preço máx. (R$)"><input className={inputClass} inputMode="decimal" value={form.max_price} onChange={e=>{setForm(v=>({...v,max_price:e.target.value}));reset();}} /></Field>
        <Field label="Desconto mín. (%)"><input className={inputClass} type="number" min="0" max="100" step="1" value={form.min_discount} onChange={e=>{setForm(v=>({...v,min_discount:e.target.value}));reset();}} /></Field>
        <Field label="Comissão mín. (%)"><input className={inputClass} type="number" min="0" max="100" step="0.1" value={form.min_commission} onChange={e=>{setForm(v=>({...v,min_commission:e.target.value}));reset();}} /></Field>
        <Field label="Nota mín. (0–5)"><input className={inputClass} type="number" min="0" max="5" step="0.1" value={form.min_rating} onChange={e=>{setForm(v=>({...v,min_rating:e.target.value}));reset();}} /></Field>
      </div>
      <p className="mt-2 text-[10px] text-slate-500">Melhor oferta ordena por queda de preço observada, desconto informado, nota, vendas e comissão, usando apenas os campos fornecidos pela loja. Dados indisponíveis não são estimados. A comparação usa categoria e especificações reconhecidas; itens sem correspondência segura são omitidos. Considera apenas resultados desta página.</p>
      {marketplace==='shopee'&&<details className="mt-4 rounded-xl border border-line/70 p-3"><summary className="cursor-pointer text-xs font-medium text-slate-300">Filtros avançados da Shopee</summary><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{([['category_id','ID da categoria'],['list_type','Tipo de oferta (0–6)'],['match_id','ID de campanha'],['item_id','ID do produto'],['shop_id','ID da loja']] as const).map(([key,label])=><Field key={key} label={label}><input className={inputClass} inputMode="numeric" value={advanced[key]} onChange={e=>{setAdvanced(v=>({...v,[key]:e.target.value.replace(/\D/g,'')}));reset();}} /></Field>)}<Field label="Ordenação (1–5)"><select className={inputClass} value={advanced.sort_type} onChange={e=>{setAdvanced(v=>({...v,sort_type:e.target.value}));reset();}}><option value="">Padrão da Shopee</option>{[1,2,3,4,5].map(n=><option key={n} value={n}>Opção {n}</option>)}</select></Field><label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={advanced.is_ams_offer} onChange={e=>{setAdvanced(v=>({...v,is_ams_offer:e.target.checked}));reset();}} />Somente ofertas AMS</label><label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={advanced.is_key_seller} onChange={e=>{setAdvanced(v=>({...v,is_key_seller:e.target.checked}));reset();}} />Somente vendedores-chave</label></div></details>}
      <p className="mt-3 text-[11px] text-slate-500">Adicione ao menos uma palavra-chave. O nicho é opcional; os resultados só aparecem quando correspondem a todas as palavras-chave informadas.</p>
      <p className="mt-3 text-[10px] text-slate-500">Shopee: links curtos usam a API oficial. O contrato atual de busca não informa cupom; o sistema só exibirá um quando houver campo oficial retornado.</p>
      <p className="mt-1 text-[10px] text-slate-500">Mercado Livre: busca com acesso autorizado à API; vincule links gerados no painel oficial. A geração automática de links não está disponível.</p>
    </Card>
    {act.error && <div className="mt-4"><Notice kind="error">{act.error}</Notice></div>}{msg && <div className="mt-4"><Notice kind="ok">{msg}</Notice></div>}
    {found !== null && <div className="mt-4 flex items-center gap-3"><span className="text-xs text-slate-400">Página {resultPage}</span><Btn disabled={resultPage <= 1 || act.busy} busy={act.busy} onClick={() => search(resultPage - 1)}>Anterior</Btn><Btn disabled={!hasNext || resultPage >= 50 || act.busy} busy={act.busy} onClick={() => search(resultPage + 1)}>Próxima</Btn></div>}
    <Card className="mt-5">{list.length === 0 ? <Empty icon="◇" title={found === null ? "Faça sua primeira busca" : act.error ? "Não foi possível carregar esta busca" : "Nenhuma oferta relacionada encontrada"} text={found === null ? "Informe ao menos uma palavra-chave para ver produtos correspondentes. Resultados antigos não são misturados." : act.error ? "A consulta não foi concluída. Resultados anteriores não são apresentados como se fossem desta pesquisa." : "Experimente um termo mais específico, como SSD, memória RAM ou placa de vídeo."} /> :
      <ul className="divide-y divide-line/60">{list.map((o) => <li key={o.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
        {o.image_url && <img src={o.image_url} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-lg object-contain bg-white" />}<div className="min-w-0 flex-1"><div className="text-sm font-medium">{o.title}</div><div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500"><span className="text-slate-200">{fmtBRL(o.price_amount)}</span>{(() => { const cheaper = cheapestComparable(o, list); return cheaper && cheaper.price_amount < o.price_amount ? <span className="text-emerald-300">Produto semelhante mais barato: {fmtBRL(cheaper.price_amount)} (economize {fmtBRL(o.price_amount - cheaper.price_amount)}) · {cheaper.title}</span> : null; })()}{o.previous_price_amount != null && o.previous_price_amount > o.price_amount && <span className="text-slate-400">Preço anterior monitorado: <s>{fmtBRL(o.previous_price_amount)}</s>{o.previous_price_observed_at ? ` · ${fmtDate(o.previous_price_observed_at)}` : ''} · pode variar por SKU</span>}{o.discount_rate ? <span>desconto informado: {o.discount_rate}%</span> : null}{o.coupon_code && <span className="text-amber-300">🎟 Cupom: {o.coupon_code}</span>}{o.rating ? <span>nota {o.rating}</span> : null}{o.commission_rate != null && <span>comissão (valor da fonte): {o.commission_rate}</span>}{o.shop_name && <span>loja: {o.shop_name}</span>}{o.sales != null && <span>vendidos: {o.sales}</span>}{o.commission_amount != null && <span>comissão estimada pela Shopee: {fmtBRL(o.commission_amount)}</span>}<span>coletado {fmtDate(o.fetched_at)}</span><Badge status={['source_provided','user_authorized'].includes(o.affiliate_link_status) ? 'verified' : 'error'} text={['source_provided','user_authorized'].includes(o.affiliate_link_status) ? (o.affiliate_link_status === 'user_authorized' ? 'link autorizado por você' : 'link fornecido pela fonte') : 'link não verificado'} /></div>{o.affiliate_url && <a className="mt-2 inline-block break-all text-[11px] text-lime hover:underline" href={o.affiliate_url} target="_blank" rel="noopener noreferrer">Link de afiliado: {o.affiliate_url}</a>}</div>
        <div className="flex flex-wrap gap-2">{ctx.canWrite && o.marketplace==='shopee' && <Btn busy={act.busy} onClick={()=>act.run(async()=>{const result=await api<{affiliate_url:string;affiliate_link_status:string}>('POST',`${ctx.base}/offers/${o.id}/shopee-short-link`);setFound(list.map(x=>x.id===o.id?{...x,...result}:x));setMsg('Link curto de afiliado gerado e salvo nesta oferta.');})}>Gerar link curto</Btn>}{ctx.isOwner && o.marketplace==='mercado_livre' && <Btn onClick={()=>{const url=window.prompt('Cole o link deste produto gerado no painel oficial de afiliados do Mercado Livre. Ao salvar, você confirma que o link é seu e está autorizado.');if(url)act.run(async()=>{await api('PUT',`${ctx.base}/offers/${o.id}/affiliate-link`,{url,authorized:true});setFound(list.map(x=>x.id===o.id ? {...x,affiliate_url:url,affiliate_link_status:'user_authorized'} : x));});}}>Vincular link autorizado</Btn>}<Btn disabled={!['source_provided','user_authorized'].includes(o.affiliate_link_status)} onClick={() => shareOffer(o)}>Compartilhar</Btn><Btn disabled={!ctx.canWrite || !['source_provided','user_authorized'].includes(o.affiliate_link_status)} onClick={() => setTarget(o)}>Enfileirar</Btn></div></li>)}</ul>}</Card>
    {target && <Enqueue offer={target} ctx={ctx} close={() => setTarget(null)} done={() => { setTarget(null); setMsg('Publicação enfileirada. Aprove-a na aba Publicações.'); }} />}
  </>;
}


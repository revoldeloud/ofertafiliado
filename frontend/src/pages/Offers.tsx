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
function shareOffer(offer: Offer) {
  const old = offer.previous_price_amount != null && offer.previous_price_amount > offer.price_amount ? '❌ De (monitorado): ~' + fmtBRL(offer.previous_price_amount) + '~\n' : '';
  const text = '🔥 OFERTA IMPERDÍVEL!\n' + offer.title + '\n' + old + '🔥 Por: ' + fmtBRL(offer.price_amount) + '\n' + (offer.affiliate_url ? '🔗 Link do produto: ' + offer.affiliate_url + '\n' : '') + '#publicidade';
  if (navigator.share) {
    void navigator.share({ title: offer.title, text }).catch(() => {});
    return;
  }
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener,noreferrer');
}
export default function Offers({ ctx }: { ctx: Ctx }) {
  const [marketplace,setMarketplace] = useState('shopee');
  const [form, setForm] = useState({ niche: '', keywords: '' });
  const [mode, setMode] = useState<'search' | 'catalog'>('search');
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
      const r = await api<{ items: Offer[]; hasNextPage: boolean }>('POST', `${ctx.base}/offers/search`, { marketplace, mode, ...(mode === 'search' ? form : {}), limit: 20, page });
      setFound(r.items);
      setResultPage(page);
      setHasNext(r.hasNextPage);
    });
  };
  return <>
    <Heading eyebrow="OPERAÇÃO / OFERTAS" title="Descoberta de ofertas" text="Resultados das APIs dos marketplaces, com origem e horário da coleta. Nada é estimado ou inventado." />
    <Card className="mt-6">
      <h2 className="text-sm font-semibold">Encontre produtos</h2><p className="mt-1 text-xs text-slate-400">Escolha a loja e digite o que procura. Esta busca não altera suas automações.</p>
      <form className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(140px,1fr)_minmax(160px,1fr)_minmax(140px,1fr)_minmax(220px,2fr)_auto] lg:items-end" onSubmit={(e) => { e.preventDefault(); search(); }}>
        <Field label="Loja"><select className={inputClass} value={marketplace} onChange={e=>{setMarketplace(e.target.value);reset();}}><option value="shopee">Shopee</option><option value="mercado_livre">Mercado Livre</option></select></Field>
        <Field label="Tipo de busca"><select className={inputClass} value={mode} onChange={(e) => { setMode(e.target.value as 'search' | 'catalog'); reset(); }}><option value="search">Por palavras-chave</option><option value="catalog">Catálogo sem filtros</option></select></Field>
        <Field label="Nicho (opcional)"><input disabled={mode === 'catalog'} className={inputClass} value={form.niche} onChange={(e) => { setForm({ ...form, niche: e.target.value }); reset(); }} placeholder="Ex.: cozinha" /></Field>
        <Field label="Palavras-chave"><KeywordInput disabled={mode === 'catalog'} value={form.keywords} onChange={keywords=>{setForm(prev=>({...prev,keywords}));reset();}} placeholder="Ex.: panela antiaderente" /></Field>
        <Btn type="submit" kind="primary" busy={act.busy} disabled={!ctx.canWrite || (mode === 'search' && form.keywords.split(',').every(k=>k.trim().length<2))}>Buscar ofertas</Btn>
      </form>
      {mode === 'catalog' && <p className="mt-3 text-xs text-amber-200">Catálogo geral de {marketplace === 'shopee' ? 'Shopee' : 'Mercado Livre'}, sem filtros. Esta opção não altera a descoberta automática das campanhas.</p>}
      {mode === 'search' && <p className="mt-3 text-[11px] text-slate-500">Adicione ao menos uma palavra-chave. O nicho é opcional; os resultados só aparecem quando correspondem a todas as palavras-chave informadas.</p>}
      <p className="mt-3 text-[10px] text-slate-500">Mercado Livre: busca com acesso autorizado à API; vincule links gerados no painel oficial. A geração automática de links não está disponível.</p>
    </Card>
    {act.error && <div className="mt-4"><Notice kind="error">{act.error}</Notice></div>}{msg && <div className="mt-4"><Notice kind="ok">{msg}</Notice></div>}
    {found !== null && <div className="mt-4 flex items-center gap-3"><span className="text-xs text-slate-400">Página {resultPage}</span><Btn disabled={resultPage <= 1 || act.busy} busy={act.busy} onClick={() => search(resultPage - 1)}>Anterior</Btn><Btn disabled={!hasNext || resultPage >= 50 || act.busy} busy={act.busy} onClick={() => search(resultPage + 1)}>Próxima</Btn></div>}
    <Card className="mt-5">{list.length === 0 ? <Empty icon="◇" title={found === null ? "Faça sua primeira busca" : act.error ? "Não foi possível carregar esta busca" : "Nenhuma oferta relacionada encontrada"} text={found === null ? "Informe o nicho ou uma palavra-chave para ver produtos correspondentes. Resultados antigos não são misturados." : act.error ? "A Shopee não concluiu a consulta. Os resultados anteriores não foram apresentados como se fossem desta pesquisa." : "Experimente um termo mais específico, como SSD, memória RAM ou placa de vídeo."} /> :
      <ul className="divide-y divide-line/60">{list.map((o) => <li key={o.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
        {o.image_url && <img src={o.image_url} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-lg object-contain bg-white" />}<div className="min-w-0 flex-1"><div className="text-sm font-medium">{o.title}</div><div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500"><span className="text-slate-200">{fmtBRL(o.price_amount)}</span>{o.previous_price_amount != null && o.previous_price_amount > o.price_amount && <span className="text-slate-400">Preço anterior monitorado: <s>{fmtBRL(o.previous_price_amount)}</s>{o.previous_price_observed_at ? ` · ${fmtDate(o.previous_price_observed_at)}` : ''} · pode variar por SKU</span>}{o.discount_rate ? <span>desconto informado: {o.discount_rate}%</span> : null}{o.rating ? <span>nota {o.rating}</span> : null}{o.commission_rate != null && <span>comissão (valor da fonte): {o.commission_rate}</span>}<span>coletado {fmtDate(o.fetched_at)}</span><Badge status={['source_provided','user_authorized'].includes(o.affiliate_link_status) ? 'verified' : 'error'} text={['source_provided','user_authorized'].includes(o.affiliate_link_status) ? (o.affiliate_link_status === 'user_authorized' ? 'link autorizado por você' : 'link fornecido pela fonte') : 'link não verificado'} /></div></div>
        <div className="flex flex-wrap gap-2">{ctx.isOwner && o.marketplace==='mercado_livre' && <Btn onClick={()=>{const url=window.prompt('Cole o link deste produto gerado no painel oficial de afiliados do Mercado Livre. Ao salvar, você confirma que o link é seu e está autorizado.');if(url)act.run(async()=>{await api('PUT',`${ctx.base}/offers/${o.id}/affiliate-link`,{url,authorized:true});setFound(list.map(x=>x.id===o.id ? {...x,affiliate_url:url,affiliate_link_status:'user_authorized'} : x));});}}>Vincular link autorizado</Btn>}<Btn disabled={!['source_provided','user_authorized'].includes(o.affiliate_link_status)} onClick={() => shareOffer(o)}>Compartilhar</Btn><Btn disabled={!ctx.canWrite || !['source_provided','user_authorized'].includes(o.affiliate_link_status)} onClick={() => setTarget(o)}>Enfileirar</Btn></div></li>)}</ul>}</Card>
    {target && <Enqueue offer={target} ctx={ctx} close={() => setTarget(null)} done={() => { setTarget(null); setMsg('Publicação enfileirada. Aprove-a na aba Publicações.'); }} />}
  </>;
}


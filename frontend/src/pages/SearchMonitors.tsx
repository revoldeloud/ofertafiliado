import { useMemo, useState } from 'react';
import type { Campaign, Ctx, SearchMonitor, SearchMonitorEvent } from '../types';
import { api } from '../api';
import { useResource } from '../hooks';
import { Badge, Btn, Card, Empty, Field, Heading, Notice, inputClass, useAction } from '../ui';
import { errorText, fmtBRL, fmtDate } from '../messages';

const money = (s: string) => s === '' ? null : Number(s);
export default function SearchMonitors({ ctx }: { ctx: Ctx }) {
  const [form, setForm] = useState({ marketplace: 'shopee', keyword: '', interval_minutes: '60', min_price: '', max_price: '', min_discount: '', min_rating: '' });
  const [selected, setSelected] = useState('');
  const [message, setMessage] = useState('');
  const action = useAction();
  const list = useResource<{ items: SearchMonitor[] }>(`${ctx.base}/search-monitors`, ctx.version);
  const campaignList = useResource<{ items: Campaign[] }>(`${ctx.base}/campaigns`, ctx.version);
  const monitors = list.data?.items ?? [];
  const activeId = selected && monitors.some((m) => m.id === selected) ? selected : monitors[0]?.id ?? '';
  const eventsPath = activeId ? `${ctx.base}/search-monitors/${activeId}/events` : null;
  const events = useResource<{ items: SearchMonitorEvent[] }>(eventsPath, ctx.version);
  const selectedMonitor = useMemo(() => monitors.find((m) => m.id === activeId), [monitors, activeId]);
  const eligibleCampaigns = (campaignList.data?.items ?? []).filter((c) => c.status === 'active' && c.destination_id && c.marketplace === selectedMonitor?.marketplace);
  const [campaignId, setCampaignId] = useState('');
  const selectedCampaign = eligibleCampaigns.find((c) => c.id === campaignId) ?? eligibleCampaigns[0];
  const create = () => action.run(async () => {
    await api('POST', `${ctx.base}/search-monitors`, {
      marketplace: form.marketplace, keyword: form.keyword.trim(), interval_minutes: Number(form.interval_minutes),
      min_price: money(form.min_price), max_price: money(form.max_price), min_discount: money(form.min_discount), min_rating: money(form.min_rating),
    });
    setForm((x) => ({ ...x, keyword: '' })); setMessage('Busca salva. A primeira consulta será executada no intervalo configurado.'); list.reload();
  });
  const queueEvent = (event: SearchMonitorEvent) => action.run(async () => {
    if (!selectedCampaign?.destination_id || selectedCampaign.marketplace !== event.marketplace) return;
    await api('POST', `${ctx.base}/search-monitors/${event.monitor_id}/events/${event.id}/publication`, { campaign_id: selectedCampaign.id, destination_id: selectedCampaign.destination_id });
    setMessage('Oferta enviada para aprovações. O servidor valida link, destino, duplicidade e idade do preço antes de criar a fila.');
    ctx.refresh();
  });
  const changeStatus = (monitor: SearchMonitor) => action.run(async () => {
    await api('PATCH', `${ctx.base}/search-monitors/${monitor.id}`, { status: monitor.status === 'active' ? 'paused' : 'active' });
    setMessage(monitor.status === 'active' ? 'Monitoramento pausado.' : 'Monitoramento retomado.'); list.reload();
  });
  const remove = (monitor: SearchMonitor) => action.run(async () => {
    if (!window.confirm(`Excluir a busca monitorada “${monitor.keyword}” e o histórico dela?`)) return;
    await api('DELETE', `${ctx.base}/search-monitors/${monitor.id}`); setMessage('Busca e histórico removidos.'); list.reload();
  });
  return <>
    <Heading eyebrow="ACOMPANHAMENTO / RADAR" title="Buscas monitoradas" text="O OfertaFiliado repete cada consulta e registra produtos novos e reduções de preço realmente observadas." />
    <Card className="mt-6">
      <h2 className="text-sm font-semibold">Criar monitoramento</h2>
      <p className="mt-1 text-xs leading-5 text-slate-400">Cada busca usa uma palavra ou frase, consulta uma página do marketplace e roda a cada 1 a 24 horas. Isso acompanha os resultados disponibilizados pela API, não varre todo o catálogo.</p>
      {action.error && <Notice kind="error">{errorText(action.error)}</Notice>}{message && <Notice kind="ok">{message}</Notice>}
      <form className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <Field label="Marketplace"><select className={inputClass} value={form.marketplace} onChange={(e) => setForm({ ...form, marketplace: e.target.value })}><option value="shopee">Shopee</option><option value="mercado_livre">Mercado Livre</option><option value="aliexpress">AliExpress</option></select></Field>
        <Field label="Palavra-chave"><input className={inputClass} required minLength={2} maxLength={150} value={form.keyword} onChange={(e) => setForm({ ...form, keyword: e.target.value })} placeholder="Ex.: monitor gamer" /></Field>
        <Field label="Repetir a cada (minutos)" hint="Mínimo de 60, máximo de 1440."><input className={inputClass} required type="number" min="60" max="1440" step="60" value={form.interval_minutes} onChange={(e) => setForm({ ...form, interval_minutes: e.target.value })} /></Field>
        <Field label="Preço mínimo (R$)"><input className={inputClass} type="number" min="0" step="0.01" value={form.min_price} onChange={(e) => setForm({ ...form, min_price: e.target.value })} /></Field>
        <Field label="Preço máximo (R$)"><input className={inputClass} type="number" min="0" step="0.01" value={form.max_price} onChange={(e) => setForm({ ...form, max_price: e.target.value })} /></Field>
        <Field label="Desconto mínimo (%)"><input className={inputClass} type="number" min="0" max="100" step="1" value={form.min_discount} onChange={(e) => setForm({ ...form, min_discount: e.target.value })} /></Field>
        <Field label="Nota mínima (0–5)"><input className={inputClass} type="number" min="0" max="5" step="0.1" value={form.min_rating} onChange={(e) => setForm({ ...form, min_rating: e.target.value })} /></Field>
        <div className="flex items-end"><Btn type="submit" kind="primary" busy={action.busy} disabled={!ctx.canWrite || form.keyword.trim().length < 2}>Salvar busca monitorada</Btn></div>
      </form>
    </Card>
    <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(260px,.8fr)_minmax(0,1.5fr)]">
      <Card><h2 className="text-sm font-semibold">Minhas buscas ({monitors.length})</h2>
        {list.error && <Notice kind="error">{errorText(list.error)}</Notice>}
        {monitors.length === 0 ? <Empty icon="◷" title="Nenhuma busca monitorada" text="Salve um termo acima. A conexão do marketplace precisa estar verificada." /> : <ul className="mt-3 divide-y divide-line/60">{monitors.map((m) => <li key={m.id} className="py-3">
          <button className="w-full text-left" onClick={() => setSelected(m.id)} aria-pressed={activeId === m.id}><div className="flex items-center justify-between gap-2"><span className="truncate text-xs font-semibold">{m.keyword}</span><Badge status={m.status} text={m.status === 'active' ? 'Ativa' : 'Pausada'} /></div><div className="mt-1 text-[10px] text-slate-500">{m.marketplace === 'shopee' ? 'Shopee' : m.marketplace === 'mercado_livre' ? 'Mercado Livre' : 'AliExpress'} · {m.interval_minutes} min · {m.new_offer_count} novos · {m.price_drop_count} quedas</div><div className="mt-1 text-[10px] text-slate-500">Próxima consulta: {fmtDate(m.next_run_at)}{m.last_run_status ? ` · última: ${m.last_run_status === 'failed' ? 'falhou' : 'ok'}` : ''}</div>{m.last_run_error && <div className="mt-1 text-[10px] text-red-300">{errorText(m.last_run_error)}</div>}</button>
          {ctx.canWrite && <div className="mt-2 flex gap-2"><Btn onClick={() => void changeStatus(m)}>{m.status === 'active' ? 'Pausar' : 'Retomar'}</Btn><Btn kind="danger" onClick={() => void remove(m)}>Excluir</Btn></div>}
        </li>)}</ul>}
      </Card>
      <Card><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-semibold">Novidades e quedas</h2><p className="mt-1 text-[10px] text-slate-500">{selectedMonitor ? `Histórico de “${selectedMonitor.keyword}”` : 'Selecione uma busca monitorada'}</p></div><div className="flex flex-wrap items-center gap-2">{eligibleCampaigns.length > 0 && <select aria-label="Automação para aprovar ofertas do radar" className={inputClass} value={selectedCampaign?.id ?? ''} onChange={(e) => setCampaignId(e.target.value)}>{eligibleCampaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}<Btn onClick={() => { list.reload(); events.reload(); campaignList.reload(); }}>Atualizar</Btn></div></div>
        {events.error && <Notice kind="error">{errorText(events.error)}</Notice>}
        {!activeId || !events.data?.items.length ? <Empty icon="◇" title="Sem alterações registradas" text="O primeiro resultado será registrado na próxima consulta agendada. As publicações continuam manuais e não são disparadas por este radar." /> : <ul className="mt-3 divide-y divide-line/60">{events.data.items.map((e) => <li key={e.id} className="flex gap-3 py-3">{e.image_url && <img src={e.image_url} alt="" className="h-12 w-12 shrink-0 rounded-lg bg-white object-contain" />}<div className="min-w-0 flex-1"><div className="text-xs font-medium">{e.title}</div><div className="mt-1 text-[10px] text-slate-400">{e.event_type === 'new_offer' ? 'Novo resultado' : `Preço caiu de ${fmtBRL(e.previous_price_amount ?? 0)} para ${fmtBRL(e.new_price_amount)}`} · {fmtDate(e.observed_at)}</div>{e.event_type === 'new_offer' && <div className="mt-1 text-[10px] text-slate-400">Preço observado: {fmtBRL(e.new_price_amount)}</div>}{e.affiliate_url && <a className="mt-1 inline-block text-[10px] text-lime hover:underline" href={e.affiliate_url} target="_blank" rel="noopener noreferrer">Abrir link de afiliado</a>}{ctx.canWrite && <div className="mt-2"><Btn kind="primary" busy={action.busy} disabled={!selectedCampaign || selectedCampaign.marketplace !== e.marketplace} onClick={() => void queueEvent(e)}>Enviar para aprovações</Btn></div>}</div></li>)}</ul>}
      </Card>
    </div>
    <Card className="mt-5"><h2 className="text-sm font-semibold">Sobre cupons e preço final</h2><p className="mt-2 text-xs leading-5 text-slate-400">O sistema só publica preço e desconto retornados por fonte oficial. A API de afiliados Shopee não documenta cupom em productOfferV2; cupons do Mercado Livre documentados são campanhas do vendedor e alguns só calculam no checkout. Por isso o radar não reduz o preço por conta própria nem anuncia um cupom sem termos verificáveis.</p></Card>
  </>;
}

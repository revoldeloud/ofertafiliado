import type { Ctx, Overview as O } from '../types';
import { useResource } from '../hooks';
import { api } from '../api';
import { Heading, Card, Notice, Btn, useAction } from '../ui';
import { errorText, statusText } from '../messages';

export default function Overview({ ctx }: { ctx: Ctx }) {
  const r = useResource<O>(`${ctx.base}/overview`, ctx.version);
  const act = useAction();
  if (r.loading) return <div role="status" className="text-sm text-slate-400">Carregando…</div>;
  if (r.error || !r.data) return <Notice kind="error">{errorText(r.error ?? 'SERVER_ERROR')}</Notice>;
  const d = r.data, paused = d.organization.publishing_enabled === 0;
  const conn = (p: string) => d.connections.find((c) => c.provider === p)?.status ?? 'not_configured';
  const cards: [string, number | string, string][] = [['Campanhas ativas', d.campaigns.active, `${d.campaigns.draft} rascunho(s) · ${d.campaigns.paused} pausada(s)`], ['Ofertas coletadas', d.offers, 'Catálogo pesquisado; nem todas são publicadas'], ['Destinos habilitados', `${d.destinations.enabled}/${d.destinations.total}`, 'Canais autorizados'], ['Enviadas (7 dias)', d.sent_last_7d, `${d.jobs.pending_approval} aguardando aprovação`]];
  const steps: [string, boolean, string, Parameters<Ctx['go']>[0]][] = [['Conectar uma loja', conn('shopee') === 'verified' || conn('mercado_livre') === 'verified' || conn('aliexpress') === 'verified', 'Configure Shopee, Mercado Livre ou AliExpress', 'marketplaces'], ['Conectar um canal', conn('telegram') === 'verified' || conn('whatsapp_cloudflare') === 'verified', 'Telegram ou WhatsApp com conexão verificada', 'channels'], ['Habilitar um grupo ou canal', d.destinations.enabled > 0, 'Autorize o destino e configure o intervalo de envio', 'channels'], ['Criar e ativar a automação', d.campaigns.active > 0, 'Escolha nicho, grupo e modo de aprovação', 'campaigns']];
  const next = steps.find(([,done])=>!done);
  return <>
    <Heading eyebrow="INÍCIO / VISÃO GERAL" title="Sua operação, em um só lugar" text={d.organization.name} />
    {paused && <div className="mt-5"><Notice kind="error">Publicações pausadas para toda a organização. {ctx.isOwner && <Btn kind="primary" busy={act.busy} onClick={() => act.run(async () => { await api('POST', `${ctx.base}/publishing/resume`); ctx.refresh(); })}>Retomar publicações</Btn>}</Notice></div>}
    {act.error && <Notice kind="error">{act.error}</Notice>}
    <div className="mt-6 rounded-2xl border border-lime/25 bg-lime/[.06] p-5 sm:flex sm:items-center sm:justify-between sm:gap-5">
      <div><div className="text-[11px] font-semibold uppercase tracking-widest text-lime">{next ? 'Próxima etapa' : 'Configuração concluída'}</div><h2 className="mt-2 text-lg font-semibold">{next ? next[0] : 'Acompanhe suas publicações'}</h2><p className="mt-1 text-xs leading-5 text-slate-400">{next ? next[2] : 'Veja os envios aceitos pelo provedor, falhas e ofertas aguardando aprovação.'}</p></div>
      <div className="mt-4 shrink-0 sm:mt-0"><Btn kind="primary" onClick={()=>ctx.go(next ? next[3] : 'publications')}>{next ? 'Continuar configuração' : 'Ver envios e aprovações'} →</Btn></div>
    </div>
    <div className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map(([t, v, s]) => <Card key={t}><div className="text-xs text-slate-400">{t}</div><div className="mt-4 text-3xl font-semibold tracking-tight">{v}</div><div className="mt-1 text-[11px] text-slate-500">{s}</div></Card>)}</div>
    <div className="mt-5 grid gap-4 xl:grid-cols-2">
      <Card><h2 className="font-semibold">Fila de publicações</h2><p className="mt-2 text-xs leading-5 text-slate-400">As ofertas coletadas só são enviadas após passarem pelos filtros, destino autorizado e aprovação configurada. “Enviadas” indica aceite pelo provedor, sem comprovação de leitura.</p><div className="mt-4 grid grid-cols-2 gap-3 text-center sm:grid-cols-3">{['pending_approval', 'approved', 'sent', 'failed', 'cancelled', 'running'].map((s) => <div key={s} className="rounded-xl border border-line/80 p-3"><div className="text-xl font-semibold">{d.jobs[s] ?? 0}</div><div className="mt-1 text-[11px] text-slate-400">{statusText[s]}</div></div>)}</div><button className="mt-4 text-xs font-semibold text-lime hover:underline" onClick={()=>ctx.go('publications')}>Abrir histórico e aprovações →</button></Card>
      <Card><h2 className="font-semibold">Primeiros passos</h2><div className="mt-4 space-y-2">{steps.map(([t, done, s, to]) => <button key={t} onClick={() => ctx.go(to)} className="flex w-full items-center gap-3 rounded-xl border border-line/80 p-3 text-left hover:border-lime/30"><span className={done ? 'text-lime' : 'text-slate-600'}>{done ? '✔' : '○'}</span><span><span className="block text-xs font-medium text-slate-200">{t}</span><span className="block text-[10px] text-slate-500">{s}</span></span></button>)}</div></Card>
    </div>
  </>;
}


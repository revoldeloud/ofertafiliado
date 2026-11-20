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
  const steps: [string, boolean, string, Parameters<Ctx['go']>[0]][] = [['Conectar a Shopee', conn('shopee') === 'verified', 'Credenciais da API de afiliados', 'marketplaces'], ['Conectar o bot do Telegram', conn('telegram') === 'verified', 'Token do bot (cifrado no servidor)', 'channels'], ['Cadastrar e habilitar um destino', d.destinations.enabled > 0, 'Destino verificado, autorizado e habilitado', 'channels'], ['Criar e ativar uma campanha', d.campaigns.active > 0, 'Nicho, palavras-chave e destino', 'campaigns']];
  return <>
    <Heading eyebrow="VISÃO GERAL" title="Sua operação, em um só lugar" text={d.organization.name} />
    {paused && <div className="mt-5"><Notice kind="error">Publicações pausadas para toda a organização. {ctx.isOwner && <Btn kind="primary" busy={act.busy} onClick={() => act.run(async () => { await api('POST', `${ctx.base}/publishing/resume`); ctx.refresh(); })}>Retomar publicações</Btn>}</Notice></div>}
    {act.error && <Notice kind="error">{act.error}</Notice>}
    <div className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map(([t, v, s]) => <Card key={t}><div className="text-xs text-slate-400">{t}</div><div className="mt-4 text-3xl font-semibold tracking-tight">{v}</div><div className="mt-1 text-[11px] text-slate-500">{s}</div></Card>)}</div>
    <div className="mt-5 grid gap-4 xl:grid-cols-2">
      <Card><h2 className="font-semibold">Fila de publicações</h2><p className="mt-2 text-[10px] text-slate-500">A campanha seleciona ofertas pertinentes e evita repetições. Aprovadas aguardam o intervalo e o limite diário configurados em Canais. Enviadas indica aceite pelo provedor, sem comprovação de leitura.</p><div className="mt-4 grid grid-cols-3 gap-3 text-center">{['pending_approval', 'approved', 'sent', 'failed', 'cancelled', 'running'].map((s) => <div key={s} className="rounded-xl border border-line/80 p-3"><div className="text-xl font-semibold">{d.jobs[s] ?? 0}</div><div className="mt-1 text-[10px] text-slate-500">{statusText[s]}</div></div>)}</div></Card>
      <Card><h2 className="font-semibold">Primeiros passos</h2><div className="mt-4 space-y-2">{steps.map(([t, done, s, to]) => <button key={t} onClick={() => ctx.go(to)} className="flex w-full items-center gap-3 rounded-xl border border-line/80 p-3 text-left hover:border-lime/30"><span className={done ? 'text-lime' : 'text-slate-600'}>{done ? '✔' : '○'}</span><span><span className="block text-xs font-medium text-slate-200">{t}</span><span className="block text-[10px] text-slate-500">{s}</span></span></button>)}</div></Card>
    </div>
  </>;
}


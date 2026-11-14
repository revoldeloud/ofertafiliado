import { useState } from 'react';
import type { Ctx, Job } from '../types';
import { api } from '../api';
import { useResource } from '../hooks';
import { Heading, Card, Btn, Empty, Notice, Badge, useAction } from '../ui';
import { errorText, fmtDate, statusText } from '../messages';

const FILTERS = ['', 'pending_approval', 'approved', 'sent', 'failed', 'cancelled'];
export default function Publications({ ctx }: { ctx: Ctx }) {
  const [filter, setFilter] = useState('');
  const r = useResource<{ items: Job[] }>(`${ctx.base}/publications${filter ? `?status=${filter}` : ''}`, ctx.version);
  const act = useAction();
  const call = (j: Job, a: string, body?: object) => act.run(async () => { await api('POST', `${ctx.base}/publications/${j.id}/${a}`, body); r.reload(); });
  return <>
    <Heading eyebrow="OPERAÇÃO / PUBLICAÇÕES" title="Fila e histórico" text="O texto aprovado é exatamente o que será enviado. Preço e link vêm do registro verificado da fonte." />
    <div className="mt-5 flex flex-wrap gap-2" role="tablist">{FILTERS.map((f) => <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)} className={`rounded-full border px-3 py-1.5 text-xs ${filter === f ? 'border-lime/40 bg-lime/10 text-lime' : 'border-line text-slate-400'}`}>{f ? statusText[f] : 'Todas'}</button>)}</div>
    {act.error && <div className="mt-4"><Notice kind="error">{act.error}</Notice></div>}
    <div className="mt-5 space-y-3">{r.loading ? <div role="status" className="text-sm text-slate-400">Carregando…</div> : (r.data?.items ?? []).length === 0 ? <Card><Empty icon="↗" title="Nenhuma publicação" text="Enfileire ofertas na aba Ofertas ou ative uma campanha." /></Card> :
      r.data!.items.map((j) => <Card key={j.id}>
        <div className="flex flex-wrap items-center gap-2"><Badge status={j.status} /><span className="text-xs text-slate-400">{j.campaign_name}</span><span className="text-[10px] text-slate-600">criada {fmtDate(j.created_at)}{j.sent_at ? ` · enviada ${fmtDate(j.sent_at)}` : ''}{j.scheduled_for ? ` · agendada ${fmtDate(j.scheduled_for)}` : ''}{j.next_attempt_at && j.status === 'approved' ? ` · próxima tentativa ${fmtDate(j.next_attempt_at)}` : ''}</span></div>
        <pre className="mt-3 whitespace-pre-wrap break-words rounded-xl border border-line/70 bg-[#0c111a] p-3 text-xs text-slate-300">{j.message_text}</pre>
        {j.last_error && <p className="mt-2 text-[11px] text-red-300">{errorText(j.last_error)}</p>}
        {ctx.canWrite && <div className="mt-3 flex flex-wrap gap-2">
          {j.status === 'pending_approval' && <><Btn kind="primary" busy={act.busy} onClick={() => call(j, 'approve')}>Aprovar</Btn><Btn busy={act.busy} onClick={() => call(j, 'approve', { send_now: true })}>Aprovar e enviar agora</Btn></>}
          {['pending_approval', 'approved'].includes(j.status) && <Btn kind="danger" busy={act.busy} onClick={() => call(j, 'cancel')}>Cancelar</Btn>}
          {j.status === 'failed' && j.last_error !== 'OFFER_STALE' && <Btn busy={act.busy} onClick={() => { if (j.last_error !== 'UNKNOWN_DELIVERY' || window.confirm('A entrega anterior é incerta. Reenviar pode duplicar a mensagem no canal. Continuar?')) call(j, 'retry', { confirm_duplicate_risk: j.last_error === 'UNKNOWN_DELIVERY' }); }}>Reprocessar</Btn>}
        </div>}
      </Card>)}</div>
  </>;
}

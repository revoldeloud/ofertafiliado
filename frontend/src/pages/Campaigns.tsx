import { useState } from 'react';
import type { Campaign, Ctx, Destination } from '../types';
import { api } from '../api';
import { useResource } from '../hooks';
import { Heading, Card, Btn, Empty, Field, Modal, Notice, Badge, inputClass, useAction } from '../ui';
import { fmtDate } from '../messages';

type Draft = { name: string; marketplace: string; niche: string; keywords: string; exclude_keywords: string; min_price: string; max_price: string; interval_minutes: string; destination_id: string; auto_approve: boolean };
const blank: Draft = { name: '', marketplace: 'shopee', niche: '', keywords: '', exclude_keywords: '', min_price: '', max_price: '', interval_minutes: '60', destination_id: '', auto_approve: false };
const toDraft = (c: Campaign): Draft => ({ name: c.name, marketplace: c.marketplace, niche: c.niche, keywords: c.keywords, exclude_keywords: c.exclude_keywords, min_price: c.min_price?.toString() ?? '', max_price: c.max_price?.toString() ?? '', interval_minutes: String(c.interval_minutes), destination_id: c.destination_id ?? '', auto_approve: c.auto_approve === 1 });
const toBody = (d: Draft) => ({ name: d.name, marketplace: d.marketplace, niche: d.niche, keywords: d.keywords, exclude_keywords: d.exclude_keywords, min_price: d.min_price === '' ? null : Number(d.min_price), max_price: d.max_price === '' ? null : Number(d.max_price), interval_minutes: Number(d.interval_minutes), destination_id: d.destination_id || null, auto_approve: d.auto_approve });

function Form({ ctx, editing, dests, close, saved }: { ctx: Ctx; editing: Campaign | null; dests: Destination[]; close: () => void; saved: () => void }) {
  const [d, setD] = useState<Draft>(editing ? toDraft(editing) : blank);
  const act = useAction();
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value });
  const submit = () => act.run(async () => { await api(editing ? 'PATCH' : 'POST', `${ctx.base}/campaigns${editing ? '/' + editing.id : ''}`, toBody(d)); saved(); });
  return <Modal title={editing ? 'Editar campanha' : 'Nova campanha'} close={close}>
    {act.error && <Notice kind="error">{act.error}</Notice>}
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <Field label="Nome"><input className={inputClass} value={d.name} onChange={set('name')} required minLength={2} maxLength={100} /></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Marketplace"><select className={inputClass} value={d.marketplace} onChange={set('marketplace')}><option value="shopee">Shopee</option><option value="mercado_livre">Mercado Livre (só rascunho)</option></select></Field><Field label="Nicho"><input className={inputClass} value={d.niche} onChange={set('niche')} required minLength={2} maxLength={100} /></Field></div>
      <Field label="Palavras-chave"><input className={inputClass} value={d.keywords} onChange={set('keywords')} maxLength={500} /></Field>
      <Field label="Excluir (separe por vírgula)"><input className={inputClass} value={d.exclude_keywords} onChange={set('exclude_keywords')} maxLength={500} placeholder="usado, réplica" /></Field>
      <div className="grid grid-cols-3 gap-3"><Field label="Preço mín. (R$)"><input className={inputClass} inputMode="decimal" value={d.min_price} onChange={set('min_price')} /></Field><Field label="Preço máx. (R$)"><input className={inputClass} inputMode="decimal" value={d.max_price} onChange={set('max_price')} /></Field><Field label="Intervalo (min)"><input className={inputClass} inputMode="numeric" value={d.interval_minutes} onChange={set('interval_minutes')} /></Field></div>
      <Field label="Destino"><select className={inputClass} value={d.destination_id} onChange={set('destination_id')}><option value="">Sem destino</option>{dests.map((x) => <option key={x.id} value={x.id}>{x.title ?? x.external_id}{x.enabled ? '' : ' (desabilitado)'}</option>)}</select></Field>
      {ctx.isOwner && <label className="flex items-start gap-2 text-xs text-slate-300"><input type="checkbox" checked={d.auto_approve} onChange={(e) => setD({ ...d, auto_approve: e.target.checked })} className="mt-0.5" /><span>Aprovar e publicar automaticamente<span className="block text-[10px] text-amber-300/80">Opcional e sob sua responsabilidade. Por padrão toda publicação exige aprovação manual.</span></span></label>}
      <div className="flex justify-end gap-2"><Btn onClick={close}>Cancelar</Btn><Btn type="submit" kind="primary" busy={act.busy}>Salvar</Btn></div>
    </form>
  </Modal>;
}
export default function Campaigns({ ctx }: { ctx: Ctx }) {
  const list = useResource<{ items: Campaign[] }>(`${ctx.base}/campaigns`, ctx.version);
  const dests = useResource<{ items: Destination[] }>(`${ctx.base}/destinations`, ctx.version);
  const [form, setForm] = useState<{ editing: Campaign | null } | null>(null);
  const act = useAction();
  const items = list.data?.items ?? [], dn = (id: string | null) => dests.data?.items.find((d) => d.id === id);
  const op = (c: Campaign, a: 'activate' | 'pause' | 'resume') => act.run(async () => { await api('POST', `${ctx.base}/campaigns/${c.id}/${a}`); list.reload(); });
  return <>
    <Heading eyebrow="OPERAÇÃO / CAMPANHAS" title="Campanhas" text="Defina nicho, filtros e destino. Campanhas ativas buscam ofertas no intervalo definido e enfileiram para aprovação." action={ctx.canWrite && <Btn kind="primary" onClick={() => setForm({ editing: null })}>＋ Nova campanha</Btn>} />
    {act.error && <div className="mt-4"><Notice kind="error">{act.error}</Notice></div>}
    <Card className="mt-6">{list.loading ? <div role="status" className="text-sm text-slate-400">Carregando…</div> : items.length === 0 ? <Empty icon="▤" title="Nenhuma campanha por enquanto" text="Crie um rascunho para organizar sua primeira operação." /> :
      <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs"><thead><tr className="border-b border-line text-[10px] uppercase tracking-wide text-slate-500"><th className="py-3">Campanha</th><th>Nicho</th><th>Destino</th><th>Status</th><th>Última busca</th><th /></tr></thead><tbody>{items.map((c) => <tr key={c.id} className="border-b border-line/50 last:border-0">
        <td className="py-3.5 font-medium text-slate-200">{c.name}<div className="text-[10px] font-normal text-slate-500">{c.marketplace === 'shopee' ? 'Shopee' : 'Mercado Livre'} · a cada {c.interval_minutes} min{c.auto_approve ? ' · auto' : ''}</div></td><td className="text-slate-400">{c.niche}</td><td className="text-slate-400">{dn(c.destination_id)?.title ?? '—'}</td><td><Badge status={c.status} /></td><td className="text-slate-500">{fmtDate(c.last_run_at)}</td>
        <td className="space-x-1 whitespace-nowrap py-2 text-right">{ctx.canWrite && <>{c.status === 'draft' && <Btn kind="primary" onClick={() => op(c, 'activate')}>Ativar</Btn>}{c.status !== 'paused' && <Btn onClick={() => op(c, 'pause')}>Pausar</Btn>}{c.status === 'paused' && <Btn onClick={() => op(c, 'resume')}>Retomar</Btn>}<Btn onClick={() => setForm({ editing: c })}>Editar</Btn></>}</td></tr>)}</tbody></table></div>}</Card>
    {form && <Form ctx={ctx} editing={form.editing} dests={dests.data?.items ?? []} close={() => setForm(null)} saved={() => { setForm(null); list.reload(); }} />}
  </>;
}

import StorefrontSettings from './StorefrontSettings';
import { useState } from 'react';
import type { AuditEvent, Ctx, Members, Overview } from '../types';
import { api } from '../api';
import { useResource } from '../hooks';
import { Heading, Card, Btn, Field, Notice, inputClass, useAction } from '../ui';
import { fmtDate } from '../messages';

export default function Settings({ ctx }: { ctx: Ctx }) {
  const ov = useResource<Overview>(`${ctx.base}/overview`, ctx.version);
  const members = useResource<Members>(ctx.isOwner ? `${ctx.base}/members` : null, ctx.version);
  const audit = useResource<{ items: AuditEvent[] }>(`${ctx.base}/audit-events`, ctx.version);
  const [inv, setInv] = useState({ email: '', role: 'operator' });
  const act = useAction();
  const paused = ov.data?.organization.publishing_enabled === 0;
  const run = (fn: () => Promise<unknown>) => act.run(async () => { await fn(); ctx.refresh(); });
  return <>
    <Heading eyebrow="CONFIGURAÇÕES" title="Organização e segurança" text="Controle de publicações, acessos e trilha de auditoria." />
    {act.error && <div className="mt-4"><Notice kind="error">{act.error}</Notice></div>}
    <StorefrontSettings ctx={ctx} /><Card className="mt-6"><h2 className="font-semibold">Publicações</h2><p className="mt-2 text-xs text-slate-500">Interruptor imediato: com as publicações pausadas, nada é enviado nem descoberto, mesmo para jobs já aprovados.</p>
      <div className="mt-4 flex items-center gap-3"><span className={`text-sm ${paused ? 'text-red-300' : 'text-lime'}`}>{paused ? 'Pausadas' : 'Ativas'}</span>{ctx.canWrite && !paused && <Btn kind="danger" busy={act.busy} onClick={() => run(() => api('POST', `${ctx.base}/publishing/pause`))}>Pausar tudo agora</Btn>}{paused && ctx.isOwner && <Btn kind="primary" busy={act.busy} onClick={() => run(() => api('POST', `${ctx.base}/publishing/resume`))}>Retomar</Btn>}{paused && !ctx.isOwner && <span className="text-[11px] text-slate-500">Somente o proprietário retoma.</span>}</div></Card>
    {ctx.isOwner && <Card className="mt-4"><h2 className="font-semibold">Acessos</h2><p className="mt-2 text-xs text-slate-500">O login é feito pelo Cloudflare Access; aqui você libera quem pode entrar nesta organização.</p>
      <ul className="mt-4 divide-y divide-line/60 text-xs">{(members.data?.members ?? []).map((m) => <li key={m.email} className="flex items-center justify-between gap-3 py-2"><span>{m.email}</span><span className="text-slate-500">{m.role}</span>{m.role !== 'owner' && <Btn kind="danger" busy={act.busy} label={`Remover acesso de ${m.email}`} onClick={() => { if (window.confirm(`Remover o acesso de ${m.email} desta organização?`)) run(() => api('DELETE', `${ctx.base}/members/${encodeURIComponent(m.user_id)}`)); }}>Remover acesso</Btn>}</li>)}{(members.data?.invitations ?? []).map((i) => <li key={i.id} className="flex items-center justify-between py-2"><span>{i.email} <span className="text-slate-500">· convite ({i.role}) até {fmtDate(i.expires_at)}</span></span><Btn kind="danger" onClick={() => run(() => api('DELETE', `${ctx.base}/invitations/${i.id}`))}>Revogar</Btn></li>)}</ul>
      <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('POST', `${ctx.base}/invitations`, inv); setInv({ ...inv, email: '' }); }); }}>
        <div className="min-w-[220px] flex-1"><Field label="E-mail"><input className={inputClass} type="email" value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} /></Field></div>
        <div className="w-36"><Field label="Papel"><select className={inputClass} value={inv.role} onChange={(e) => setInv({ ...inv, role: e.target.value })}><option value="operator">Operador</option><option value="viewer">Leitor</option></select></Field></div><Btn type="submit" kind="primary" busy={act.busy} disabled={!inv.email}>Convidar</Btn></form></Card>}
    <Card className="mt-4"><h2 className="font-semibold">Auditoria</h2><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[480px] text-left text-xs"><thead><tr className="border-b border-line text-[10px] uppercase text-slate-500"><th className="py-2">Quando</th><th>Ação</th><th>Recurso</th><th>Autor</th></tr></thead><tbody>{(audit.data?.items ?? []).map((a) => <tr key={a.id} className="border-b border-line/40"><td className="py-2 text-slate-500">{fmtDate(a.created_at)}</td><td>{a.action}</td><td className="text-slate-500">{a.resource_type}</td><td className="text-slate-500">{a.actor_id ? 'usuário' : 'sistema'}</td></tr>)}</tbody></table></div></Card>
  </>;
}

import WhatsApp from './WhatsApp';
import { useState } from 'react';
import type { Connection, Ctx, Destination } from '../types';
import { api, ApiError } from '../api';
import { useResource } from '../hooks';
import { Heading, Card, Btn, Empty, Field, Notice, Badge, inputClass, useAction } from '../ui';
import { errorText, fmtDate } from '../messages';

function DestinationLimits({ctx,d,done}:{ctx:Ctx;d:Destination;done:()=>void}) {
 const [gap,setGap]=useState(String(d.min_interval_minutes)),[daily,setDaily]=useState(String(d.daily_limit));const act=useAction();
 return <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();act.run(async()=>{await api('PATCH',`${ctx.base}/destinations/${d.id}`,{min_interval_minutes:Number(gap),daily_limit:Number(daily)});done();});}}>
 <Field label="Intervalo mínimo (min)"><input className={inputClass+' w-28'} type="number" min="5" max="1440" value={gap} onChange={e=>setGap(e.target.value)} /></Field>
 <Field label="Limite diário"><input className={inputClass+' w-28'} type="number" min="1" max="200" value={daily} onChange={e=>setDaily(e.target.value)} /></Field><Btn type="submit" busy={act.busy}>Salvar limites</Btn>{act.error && <Notice kind="error">{act.error}</Notice>}</form>;
}
export default function Channels({ ctx }: { ctx: Ctx }) {
  const conns = useResource<{ items: Connection[] }>(`${ctx.base}/connections`, ctx.version);
  const dests = useResource<{ items: Destination[] }>(`${ctx.base}/destinations`, ctx.version);
  const [token, setToken] = useState(''), [chat, setChat] = useState(''), [ok, setOk] = useState('');
  const act = useAction();
  const tg = conns.data?.items.find((c) => c.provider === 'telegram');
  const reloadAll = () => { conns.reload(); dests.reload(); };
  const run = (fn: () => Promise<unknown>, msg = '') => act.run(async () => { setOk(''); const result = await fn() as { status?: string; last_error?: string } | undefined; reloadAll(); if (result?.status === 'error') throw new ApiError(result.last_error ?? 'PROVIDER_FAILURE', 422); setOk(msg); });
  const dest = (id: string, a: string, method = 'POST') => run(() => api(method, `${ctx.base}/destinations/${id}${a}`), '');
  return <>
    <Heading eyebrow="CONEXÕES / CANAIS" title="Canais de publicação" text="O bot do Telegram precisa de permissão de publicação. Para WhatsApp, use somente grupos autorizados. As chaves ficam cifradas no servidor." />
    {act.error && <div className="mt-4"><Notice kind="error">{act.error}</Notice></div>}{ok && <div className="mt-4"><Notice kind="ok">{ok}</Notice></div>}
    <Card className="mt-6"><div className="flex items-center justify-between"><h2 className="font-semibold">Telegram Bot</h2><Badge status={tg?.status ?? 'not_configured'} /></div>
      {tg?.last_error && <p className="mt-2 text-[11px] text-red-300">{errorText(tg.last_error)}</p>}{tg?.last_verified_at && <p className="mt-2 text-[11px] text-slate-500">Verificado em {fmtDate(tg.last_verified_at)}</p>}
      {ctx.isOwner ? <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { const result = await api('PUT', `${ctx.base}/connections/telegram`, { bot_token: token }); setToken(''); return result; }, 'Token salvo e verificado.'); }}>
        <div className="min-w-[240px] flex-1"><Field label="Token do bot (BotFather)"><input className={inputClass} type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder={tg ? '•••••••• (cole novo token para substituir)' : '123456789:AA…'} /></Field></div>
        <Btn type="submit" kind="primary" busy={act.busy} disabled={!token}>Salvar e verificar</Btn>{tg && <Btn kind="danger" onClick={() => { if (window.confirm('Remover o token e desabilitar os destinos do Telegram?')) run(() => api('DELETE', `${ctx.base}/connections/telegram`), 'Conexão removida.'); }}>Remover</Btn>}</form> : <p className="mt-3 text-xs text-slate-500">Somente o proprietário gerencia credenciais.</p>}</Card>
    <Card className="mt-4"><h2 className="font-semibold">Destinos</h2>
      {ctx.isOwner && tg?.status === 'verified' && <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('POST', `${ctx.base}/destinations`, { channel: 'telegram', chat }); setChat(''); }, 'Destino verificado. Habilite-o para permitir envios.'); }}>
        <div className="min-w-[220px] flex-1"><Field label="Canal ou grupo" hint="@usuario do canal ou ID numérico. O bot deve ser administrador."><input className={inputClass} value={chat} onChange={(e) => setChat(e.target.value)} placeholder="@meucanal" /></Field></div><Btn type="submit" kind="primary" busy={act.busy} disabled={!chat}>Adicionar e verificar</Btn></form>}
      {(dests.data?.items ?? []).length === 0 ? <Empty icon="◉" title="Nenhum destino" text="Verifique o bot e cadastre um canal onde ele seja administrador." /> :
        <ul className="mt-4 divide-y divide-line/60">{dests.data!.items.map((d) => <li key={d.id} className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center"><div className="min-w-0 flex-1"><div className="text-sm font-medium">{d.title ?? d.external_id} <span className="text-[10px] text-slate-500">{d.channel === 'whatsapp' ? 'WhatsApp' : 'Telegram'}</span></div><div className="mt-1 flex flex-wrap gap-2 text-[11px] text-slate-500"><Badge status={d.enabled ? 'active' : 'paused'} text={d.enabled ? 'Habilitado' : 'Desabilitado'} /><span>{d.verified_at ? `verificado ${fmtDate(d.verified_at)}` : 'não verificado'}</span><span>mín. {d.min_interval_minutes} min entre envios · máx. {d.daily_limit}/dia</span>{d.last_error && <span className="text-red-300">{errorText(d.last_error)}</span>}</div>{ctx.isOwner && <DestinationLimits ctx={ctx} d={d} done={reloadAll} />}</div>
          <div className="flex flex-wrap gap-2">{ctx.canWrite && <Btn onClick={() => run(() => api('POST', `${ctx.base}/destinations/${d.id}/test`), 'Mensagem de teste enviada.')}>Enviar teste</Btn>}{ctx.isOwner && <><Btn onClick={() => dest(d.id, '/verify')}>Reverificar</Btn><Btn kind={d.enabled ? 'danger' : 'primary'} disabled={!d.enabled && !d.verified_at} onClick={() => run(() => api('PATCH', `${ctx.base}/destinations/${d.id}`, { enabled: !d.enabled }))}>{d.enabled ? 'Desabilitar' : 'Habilitar'}</Btn></>}</div></li>)}</ul>}</Card>
    <WhatsApp ctx={ctx} refresh={reloadAll} />
  </>;
}


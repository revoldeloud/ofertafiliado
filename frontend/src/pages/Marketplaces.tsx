import { useState } from 'react';
import type { Connection, Ctx } from '../types';
import { api, ApiError } from '../api';
import { useResource } from '../hooks';
import { Heading, Card, Btn, Field, Notice, Badge, inputClass, useAction } from '../ui';
import { errorText, fmtDate } from '../messages';
import ShopeeApiTools from './ShopeeApiTools';

export default function Marketplaces({ ctx }: { ctx: Ctx }) {
  const conns = useResource<{ items: Connection[] }>(`${ctx.base}/connections`, ctx.version);
  const [f, setF] = useState({ app_id: '', secret: '' }), [ok, setOk] = useState('');
  const [ml,setMl]=useState({access_token:'',refresh_token:'',client_id:'',client_secret:''});
  const act = useAction();
  const sp = conns.data?.items.find((c) => c.provider === 'shopee');
  const mlConn = conns.data?.items.find((c) => c.provider === 'mercado_livre');
  const run = (fn: () => Promise<unknown>, msg: string) => act.run(async () => { setOk(''); const result = await fn() as { status?: string; last_error?: string } | undefined; conns.reload(); if (result?.status === 'error') throw new ApiError(result.last_error ?? 'PROVIDER_FAILURE', 422); setOk(msg); });
  return <>
    <Heading eyebrow="CONEXÕES / MARKETPLACES" title="Marketplaces" text="Fontes oficiais. A plataforma nunca cria preços, descontos, comissões ou links por conta própria." />
    {act.error && <div className="mt-4"><Notice kind="error">{act.error}</Notice></div>}{ok && <div className="mt-4"><Notice kind="ok">{ok}</Notice></div>}
    <Card className="mt-6"><div className="flex items-center justify-between"><h2 className="font-semibold">Shopee Afiliados</h2><Badge status={sp?.status ?? 'not_configured'} /></div>
      <p className="mt-2 text-xs text-slate-500">Requer App ID e Secret da API de afiliados aprovada para sua conta. A verificação consulta o catálogo real. A pesquisa por palavra-chave pode ficar indisponível mesmo com a conexão verificada.</p>
      {sp?.last_error && <p className="mt-2 text-[11px] text-red-300">{errorText(sp.last_error)}</p>}{sp?.last_verified_at && <p className="mt-2 text-[11px] text-slate-500">Verificado em {fmtDate(sp.last_verified_at)}</p>}
      {ctx.isOwner ? <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); run(async () => { const result = await api('PUT', `${ctx.base}/connections/shopee`, { app_id: f.app_id.trim(), secret: f.secret.trim() }); setF({ app_id: '', secret: '' }); return result; }, 'Credenciais salvas e verificadas.'); }}>
        <Field label="App ID"><input className={inputClass} autoComplete="off" value={f.app_id} onChange={(e) => setF({ ...f, app_id: e.target.value })} /></Field>
        <Field label="Secret"><input className={inputClass} type="password" autoComplete="off" value={f.secret} onChange={(e) => setF({ ...f, secret: e.target.value })} /></Field>
        <div className="flex gap-2 sm:col-span-2"><Btn type="submit" kind="primary" busy={act.busy} disabled={!f.app_id || !f.secret}>Salvar e verificar</Btn>{sp && <><Btn busy={act.busy} onClick={() => run(() => api('POST', `${ctx.base}/connections/shopee/verify`), 'Verificação concluída.')}>Reverificar</Btn><Btn kind="danger" onClick={() => { if (window.confirm('Remover as credenciais da Shopee?')) run(() => api('DELETE', `${ctx.base}/connections/shopee`), 'Conexão removida.'); }}>Remover</Btn></>}</div></form> : <p className="mt-3 text-xs text-slate-500">Somente o proprietário gerencia credenciais.</p>}</Card>
    <Card className="mt-4"><div className="flex items-center justify-between"><h2 className="font-semibold">Mercado Livre</h2><Badge status={mlConn?.status ?? 'not_configured'} /></div>
    <p className="mt-2 text-xs leading-5 text-slate-400">Informe tokens obtidos pelo fluxo OAuth do Mercado Livre. O acesso ao catálogo depende das permissões concedidas pelo provedor. A geração automática de links de afiliado não tem contrato autorizado validado; links podem ser vinculados na tela Ofertas após geração no painel oficial.</p>
    {ctx.isOwner && <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();run(async()=>{const result=await api('PUT',`${ctx.base}/connections/mercado_livre`,ml);setMl({access_token:'',refresh_token:'',client_id:'',client_secret:''});return result;},'Conexão Mercado Livre verificada.');}}>
    {(['access_token','refresh_token','client_id','client_secret'] as const).map(k=><Field key={k} label={({access_token:'Access Token',refresh_token:'Refresh Token (para renovação)',client_id:'App ID (para renovação)',client_secret:'Client Secret (para renovação)'})[k]}><input className={inputClass} type={k==='client_id' ? 'text' : 'password'} autoComplete="off" value={ml[k]} onChange={e=>setMl({...ml,[k]:e.target.value})} required={k==='access_token'} /></Field>)}
    <div className="flex flex-wrap gap-2 sm:col-span-2"><Btn type="submit" kind="primary" busy={act.busy} disabled={!ml.access_token.trim()}>Salvar e verificar Mercado Livre</Btn>{mlConn && <><Btn busy={act.busy} onClick={()=>run(()=>api('POST',`${ctx.base}/connections/mercado_livre/verify`),'Conexão verificada.')}>Reverificar</Btn><Btn kind="danger" onClick={()=>{if(window.confirm('Remover conexão Mercado Livre?'))run(()=>api('DELETE',`${ctx.base}/connections/mercado_livre`),'Conexão removida.');}}>Remover</Btn></>}</div></form>}</Card>
    <ShopeeApiTools ctx={ctx} />
  </>;
}


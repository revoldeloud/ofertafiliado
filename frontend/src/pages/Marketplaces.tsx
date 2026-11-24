import { useEffect, useState } from 'react';
import type { Connection, Ctx } from '../types';
import { api, ApiError } from '../api';
import { useResource } from '../hooks';
import { Heading, Card, Btn, Field, Notice, Badge, inputClass, useAction } from '../ui';
import { errorText, fmtDate } from '../messages';
import ShopeeApiTools from './ShopeeApiTools';

export default function Marketplaces({ ctx }: { ctx: Ctx }) {
  const conns = useResource<{ items: Connection[] }>(`${ctx.base}/connections`, ctx.version);
  const [f, setF] = useState({ app_id: '', secret: '' }), [ok, setOk] = useState('');
  const [ml,setMl]=useState({client_id:'',client_secret:''});
  const [ae,setAe]=useState({app_key:'',app_secret:'',tracking_id:''});
  const act = useAction();
  const sp = conns.data?.items.find((c) => c.provider === 'shopee');
  const mlConn = conns.data?.items.find((c) => c.provider === 'mercado_livre');
  const aeConn = conns.data?.items.find((c) => c.provider === 'aliexpress');
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('oauth') === 'mercado_livre_connected') setOk('Mercado Livre conectado e verificado.');
    if (params.has('oauth')) { params.delete('oauth'); window.history.replaceState({}, '', `${window.location.pathname}${params.size ? `?${params}` : ''}${window.location.hash}`); }
  }, []);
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
    <p className="mt-2 text-xs leading-5 text-slate-400">Conecte sua conta pelo OAuth oficial do Mercado Livre. O App ID e o Client Secret ficam no servidor; tokens e renovação são mantidos criptografados. A geração automática de links de afiliado ainda não foi validada; links oficiais podem ser vinculados na tela Ofertas.</p>
    {ctx.isOwner && <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <Field label="App ID"><input className={inputClass} autoComplete="off" value={ml.client_id} onChange={e=>setMl({...ml,client_id:e.target.value})} /></Field>
      <Field label="Client Secret"><input className={inputClass} type="password" autoComplete="new-password" value={ml.client_secret} onChange={e=>setMl({...ml,client_secret:e.target.value})} /></Field>
      <div className="sm:col-span-2"><Field label="URI de redirecionamento para cadastrar no Mercado Livre Developer Center"><input className={inputClass} readOnly value={`${window.location.origin}/v1/oauth/mercado_livre/callback`} /></Field><p className="mt-1 text-[10px] text-slate-500">Cadastre esta URI exatamente como aparece, incluindo HTTPS e caminho. A autorização expira em 10 minutos.</p></div>
      <div className="flex flex-wrap gap-2 sm:col-span-2"><Btn kind="primary" busy={act.busy} disabled={!ml.client_id.trim() || !ml.client_secret.trim()} onClick={()=>act.run(async()=>{const r=await api<{authorization_url:string}>('POST',`${ctx.base}/connections/mercado_livre/authorize`,ml);window.location.assign(r.authorization_url);})}>Conectar conta Mercado Livre</Btn>{mlConn && <><Btn busy={act.busy} onClick={()=>run(()=>api('POST',`${ctx.base}/connections/mercado_livre/verify`),'Conexão verificada.')}>Reverificar</Btn><Btn kind="danger" onClick={()=>{if(window.confirm('Remover conexão Mercado Livre?'))run(()=>api('DELETE',`${ctx.base}/connections/mercado_livre`),'Conexão removida.');}}>Remover</Btn></>}</div>
    </div>}</Card>
    <Card className="mt-4"><div className="flex items-center justify-between"><h2 className="font-semibold">AliExpress Afiliados</h2><Badge status={aeConn?.status ?? 'not_configured'} /></div>
      <p className="mt-2 text-xs leading-5 text-slate-400">Busca produtos com a API oficial de afiliados, direcionada ao Brasil (BRL/PT). Requer acesso aprovado à Affiliate API, App Key, App Secret e Tracking ID do mesmo portal. O sistema valida as credenciais com uma consulta real e usa o link promocional retornado pela API.</p>
      {aeConn?.last_error && <p className="mt-2 text-[11px] text-red-300">{errorText(aeConn.last_error)}</p>}{aeConn?.last_verified_at && <p className="mt-2 text-[11px] text-slate-500">Verificado em {fmtDate(aeConn.last_verified_at)}</p>}
      {ctx.isOwner ? <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(e)=>{e.preventDefault();run(async()=>{const result=await api('PUT',`${ctx.base}/connections/aliexpress`,ae);setAe({app_key:'',app_secret:'',tracking_id:''});return result;},'AliExpress salvo e verificado.');}}>
        <Field label="App Key"><input className={inputClass} autoComplete="off" value={ae.app_key} onChange={e=>setAe({...ae,app_key:e.target.value})} /></Field>
        <Field label="App Secret"><input className={inputClass} type="password" autoComplete="new-password" value={ae.app_secret} onChange={e=>setAe({...ae,app_secret:e.target.value})} /></Field>
        <Field label="Tracking ID"><input className={inputClass} autoComplete="off" value={ae.tracking_id} onChange={e=>setAe({...ae,tracking_id:e.target.value})} /></Field>
        <div className="flex flex-wrap gap-2 sm:col-span-2"><Btn type="submit" kind="primary" busy={act.busy} disabled={!ae.app_key.trim()||!ae.app_secret.trim()||!ae.tracking_id.trim()}>Salvar e verificar</Btn>{aeConn&&<><Btn busy={act.busy} onClick={()=>run(()=>api('POST',`${ctx.base}/connections/aliexpress/verify`),'Verificação concluída.')}>Reverificar</Btn><Btn kind="danger" onClick={()=>{if(window.confirm('Remover credenciais AliExpress?'))run(()=>api('DELETE',`${ctx.base}/connections/aliexpress`),'Conexão removida.');}}>Remover</Btn></>}</div>
      </form> : <p className="mt-3 text-xs text-slate-500">Somente o proprietário gerencia credenciais.</p>}</Card>
    <ShopeeApiTools ctx={ctx} />
  </>;
}


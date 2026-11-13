import React, {useCallback, useEffect, useRef, useState} from 'react';

type Campaign={id:string;name:string;marketplace:string;niche:string;keywords:string;status:string};
type Organization={id:string;name:string;role:string};
type Session={user_id:string;organizations:Organization[]};
type GoogleApi={accounts:{id:{initialize:(x:{client_id:string;callback:(r:{credential:string})=>void;use_fedcm_for_button:boolean})=>void;renderButton:(e:HTMLElement,options:object)=>void}}};
declare global { interface Window { google?:GoogleApi } }
const input='w-full rounded-lg border border-line bg-[#0c111a] px-3 py-2.5 text-sm text-slate-100';
const blank=()=>({name:'',marketplace:'shopee',niche:'',keywords:''});
async function api(path:string, options:RequestInit={}) {
  const response=await fetch(path,{...options,credentials:'same-origin',headers:{...(options.body?{'content-type':'application/json'}:{}),...options.headers}});
  const data=await response.json().catch(()=>({}));
  if(!response.ok) { const error=new Error(data.code||'SERVER_ERROR') as Error & {status:number};error.status=response.status;throw error; }
  return data;
}
function friendly(e:unknown) {
  const err=e as Error & {status?:number};
  if(err.message==='ACCESS_NOT_PROVISIONED') return 'Sua conta ainda não foi autorizada. Solicite acesso ao responsável pela plataforma.';
  if(err.status===401) return 'Sua sessão terminou. Entre novamente.';
  if(err.status===403) return 'Você não tem permissão para realizar esta ação.';
  return 'Não foi possível concluir a operação. Tente novamente.';
}
function GoogleButton({clientId,onCredential,onError}:{clientId:string;onCredential:(credential:string)=>void;onError:()=>void}) {
  const target=useRef<HTMLDivElement>(null);const callback=useRef(onCredential); callback.current=onCredential;
  useEffect(()=>{
    let active=true;const install=()=>{if(!active||!target.current||!window.google){if(active)onError();return;}window.google.accounts.id.initialize({client_id:clientId,callback:r=>callback.current(r.credential),use_fedcm_for_button:true});window.google.accounts.id.renderButton(target.current,{theme:'outline',size:'large',text:'signin_with'});};
    if(window.google){install();return()=>{active=false}};
    const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.onload=install;script.onerror=()=>active&&onError();document.head.appendChild(script);
    return()=>{active=false;script.remove()};
  },[clientId,onError]);
  return <div ref={target}/>;
}
export function ConnectedApp({clientId}:{clientId:string}) {
  const [session,setSession]=useState<Session|null>(null);const [checking,setChecking]=useState(true);const [org,setOrg]=useState('');
  const [items,setItems]=useState<Campaign[]>([]);const [loading,setLoading]=useState(false);const [loadFailed,setLoadFailed]=useState(false);const [message,setMessage]=useState('');
  const [draft,setDraft]=useState(blank());const [editing,setEditing]=useState<string|null>(null);const [form,setForm]=useState(false);const [busy,setBusy]=useState(false);
  const [googleError,setGoogleError]=useState(false);
  const googleLoadError=useCallback(()=>setGoogleError(true),[]);
  const loadSession=async()=>{try{const data:Session=await api('/v1/auth/me');setSession(data);setOrg(old=>data.organizations.some(o=>o.id===old)?old:(data.organizations[0]?.id||''));}catch(e){setSession(null);if((e as {status?:number}).status!==401)setMessage(friendly(e));}finally{setChecking(false)}};
  useEffect(()=>{void loadSession()},[]);
  useEffect(()=>{let active=true;if(!session||!org){setItems([]);return;}setLoading(true);setLoadFailed(false);setItems([]);api(`/v1/organizations/${encodeURIComponent(org)}/campaigns`).then(data=>{if(active)setItems(data.items)}).catch(e=>{if(active){setLoadFailed(true);setMessage(friendly(e))}}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[session,org]);
  const refresh=async()=>{const data=await api(`/v1/organizations/${encodeURIComponent(org)}/campaigns`);setItems(data.items)};
  const login=async(credential:string)=>{setBusy(true);setMessage('');try{await api('/v1/auth/google',{method:'POST',body:JSON.stringify({credential})});await loadSession()}catch(e){setMessage(friendly(e))}finally{setBusy(false)}};
  const signOut=async()=>{setBusy(true);try{await api('/v1/auth/logout',{method:'POST'});setSession(null);setItems([]);setOrg('');setMessage('Sessão encerrada.')}catch(e){setMessage(friendly(e))}finally{setBusy(false)}};
  const save=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setMessage('');let saved=false;try{const base=`/v1/organizations/${encodeURIComponent(org)}/campaigns`;await api(editing?`${base}/${encodeURIComponent(editing)}`:base,{method:editing?'PUT':'POST',body:JSON.stringify(draft)});saved=true;setForm(false);await refresh()}catch(e){if(saved){setLoadFailed(true);setMessage('Campanha salva, mas não foi possível atualizar a lista. Recarregue a página.')}else setMessage(friendly(e))}finally{setBusy(false)}};
  const changeStatus=async(c:Campaign)=>{setBusy(true);setMessage('');try{await api(`/v1/organizations/${encodeURIComponent(org)}/campaigns/${encodeURIComponent(c.id)}/${c.status==='paused'?'resume':'pause'}`,{method:'POST'});await refresh()}catch(e){setMessage(friendly(e))}finally{setBusy(false)}};
  if(checking) return <main className="min-h-screen p-8 text-slate-300">Verificando sessão…</main>;
  if(!session) return <main className="grid min-h-screen place-items-center p-6"><section className="w-full max-w-md rounded-2xl border border-line bg-panel p-8"><p className="text-lime">OFERTAFILIADO</p><h1 className="mt-4 text-2xl font-semibold">Entre na sua conta</h1><p className="mt-3 text-sm text-slate-400">Use uma conta Google previamente autorizada.</p><div className="mt-6"><GoogleButton clientId={clientId} onCredential={login} onError={googleLoadError}/></div>{googleError&&<p role="alert" className="mt-4 text-sm text-amber-200">Não foi possível carregar o acesso do Google.</p>}{message&&<p role="status" className="mt-4 text-sm text-amber-200">{message}</p>}{busy&&<p className="mt-4 text-sm">Conectando…</p>}</section></main>;
  const selected=session.organizations.find(x=>x.id===org);const canWrite=selected?.role==='owner'||selected?.role==='operator';
  return <main className="min-h-screen bg-ink p-4 sm:p-8"><div className="mx-auto max-w-5xl"><header className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5"><div><p className="text-sm font-semibold text-lime">OFERTAFILIADO</p><h1 className="mt-1 text-2xl font-semibold">Campanhas</h1></div><button disabled={busy} onClick={signOut} className="rounded-lg border border-line px-4 py-2 text-sm">Sair</button></header>
    {message&&<p role="status" className="mt-4 rounded-lg bg-amber-400/10 p-3 text-sm text-amber-200">{message}</p>}
    {!session.organizations.length?<p className="mt-8 text-slate-300">Sua conta ainda não pertence a um espaço de trabalho.</p>:<><div className="mt-6 flex flex-wrap items-end justify-between gap-4"><label className="text-sm text-slate-400">Espaço de trabalho<select aria-label="Espaço de trabalho" className={`${input} mt-2`} disabled={busy} value={org} onChange={e=>{setForm(false);setMessage('');setOrg(e.target.value)}}>{session.organizations.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>{canWrite&&<button onClick={()=>{setEditing(null);setDraft(blank());setForm(true)}} className="rounded-lg bg-lime px-4 py-2 text-sm font-semibold text-ink">Nova campanha</button>}</div>
    <p className="mt-3 text-xs text-slate-400">Campanhas são rascunhos; buscas e envios automáticos ainda não estão ativos.</p>
    {form&&<form onSubmit={save} className="mt-6 grid gap-4 rounded-2xl border border-line bg-panel p-5"><h2 className="font-semibold">{editing?'Editar campanha':'Nova campanha'}</h2><label className="text-sm">Nome<input required minLength={2} maxLength={100} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})} className={`${input} mt-1`}/></label><label className="text-sm">Marketplace<select value={draft.marketplace} onChange={e=>setDraft({...draft,marketplace:e.target.value})} className={`${input} mt-1`}><option value="shopee">Shopee</option><option value="mercado_livre">Mercado Livre</option></select></label><label className="text-sm">Nicho<input required minLength={2} maxLength={100} value={draft.niche} onChange={e=>setDraft({...draft,niche:e.target.value})} className={`${input} mt-1`}/></label><label className="text-sm">Palavras-chave<textarea maxLength={500} value={draft.keywords} onChange={e=>setDraft({...draft,keywords:e.target.value})} className={`${input} mt-1`}/></label><div className="flex gap-3"><button disabled={busy} className="rounded-lg bg-lime px-4 py-2 text-sm font-semibold text-ink">Salvar</button><button type="button" onClick={()=>setForm(false)} className="rounded-lg border border-line px-4 py-2 text-sm">Cancelar</button></div></form>}
    <section className="mt-6 rounded-2xl border border-line bg-panel p-5"><h2 className="font-semibold">Campanhas do espaço</h2>{loading?<p className="mt-4 text-sm text-slate-400">Carregando campanhas…</p>:loadFailed?<p className="mt-4 text-sm text-amber-200">Não foi possível carregar as campanhas.</p>:items.length===0?<p className="mt-4 text-sm text-slate-400">Nenhuma campanha disponível.</p>:<ul className="mt-4 space-y-3">{items.map(c=><li key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-4"><div><h3 className="font-medium">{c.name}</h3><p className="mt-1 text-xs text-slate-400">{c.niche} · {c.marketplace==='shopee'?'Shopee':'Mercado Livre'} · {c.status==='paused'?'Pausada':'Rascunho'}</p></div>{canWrite&&<div className="flex gap-2"><button disabled={busy} onClick={()=>{setEditing(c.id);setDraft({name:c.name,niche:c.niche,marketplace:c.marketplace,keywords:c.keywords});setForm(true)}} className="rounded-lg border border-line px-3 py-2 text-xs">Editar</button><button disabled={busy} onClick={()=>changeStatus(c)} className="rounded-lg border border-line px-3 py-2 text-xs">{c.status==='paused'?'Voltar a rascunho':'Pausar'}</button></div>}</li>)}</ul>}</section></>}
  </div></main>;
}

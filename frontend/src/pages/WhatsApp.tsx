import { useState } from 'react';
import type { Connection, Ctx } from '../types';
import { api, ApiError } from '../api';
import { useResource } from '../hooks';
import { Card, Btn, Field, Notice, Badge, inputClass, useAction } from '../ui';
import { errorText } from '../messages';
type Group={id:string;title:string};
export default function WhatsApp({ctx,refresh}:{ctx:Ctx;refresh:()=>void}) {
 const conns=useResource<{items:Connection[]}>(`${ctx.base}/connections`,ctx.version);
 const connection=conns.data?.items.find(c=>c.provider==='evolution');
 const [f,setF]=useState({base_url:'',api_key:'',instance:'ofertafiliado',unofficial_risk_accepted:false});
 const [qr,setQr]=useState<string|null>(null),[groups,setGroups]=useState<Group[]>([]),[ok,setOk]=useState('');const act=useAction();
 const run=(fn:()=>Promise<void>)=>act.run(async()=>{setOk('');await fn();conns.reload();refresh();});
 return <Card className="mt-4"><div className="flex items-center justify-between"><h2 className="font-semibold">WhatsApp · Evolution API</h2><Badge status={connection?.status ?? 'not_configured'} /></div>
 <p className="mt-2 text-xs leading-5 text-slate-400">Evolution API é um serviço externo persistente. A conexão por QR Code é não oficial e pode sofrer desconexões ou bloqueio de conta. Use apenas grupos com autorização. Nenhum servidor é contratado automaticamente.</p>
 {connection?.last_error && <p className="mt-2 text-xs text-amber-200">{errorText(connection.last_error)}</p>}{act.error && <Notice kind="error">{act.error}</Notice>}{ok && <Notice kind="ok">{ok}</Notice>}
 {ctx.isOwner ? <><form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();run(async()=>{const result=await api<{status:string;last_error?:string}>('PUT',`${ctx.base}/connections/evolution`,f);setF({...f,api_key:''});conns.reload();if(result.status==='verified'){setOk('WhatsApp conectado. Liste seus grupos.');return;}if(result.last_error==='EVOLUTION_DISCONNECTED'){setOk('Instância salva. Toque em Conectar / atualizar QR Code para vincular seu WhatsApp.');return;}throw new ApiError(result.last_error ?? 'PROVIDER_FAILURE',422);});}}>
 <Field label="URL HTTPS da Evolution" hint="O domínio precisa constar na lista de servidores permitidos da instalação."><input className={inputClass} type="url" required value={f.base_url} onChange={e=>setF({...f,base_url:e.target.value})} placeholder="https://evolution.seudominio.com" /></Field>
 <Field label="Chave da Evolution"><input className={inputClass} type="password" autoComplete="off" required value={f.api_key} onChange={e=>setF({...f,api_key:e.target.value})} /></Field>
 <Field label="Nome da instância existente"><input className={inputClass} required value={f.instance} onChange={e=>setF({...f,instance:e.target.value})} /></Field>
 <label className="flex items-start gap-2 text-xs text-slate-400"><input type="checkbox" required checked={f.unofficial_risk_accepted} onChange={e=>setF({...f,unofficial_risk_accepted:e.target.checked})} />Entendo os riscos da conexão não oficial e autorizo o uso desta instância.</label>
 <div><Btn type="submit" kind="primary" busy={act.busy}>Salvar e verificar</Btn></div></form>
 {connection && <div className="mt-4 flex flex-wrap gap-2"><Btn busy={act.busy} onClick={()=>run(async()=>{const r=await api<{qr:string|null;state:string}>('POST',`${ctx.base}/whatsapp/qr`);setQr(r.qr);setOk(r.state==='open' ? 'WhatsApp já conectado. Reverifique a conexão.' : 'Escaneie o QR Code no WhatsApp. Depois toque em Reverificar.');})}>Conectar / atualizar QR Code</Btn>
 <Btn busy={act.busy} onClick={()=>run(async()=>{const r=await api<{status:string;last_error?:string}>('POST',`${ctx.base}/connections/evolution/verify`);if(r.status!=='verified')throw new ApiError(r.last_error ?? 'EVOLUTION_DISCONNECTED',422);setQr(null);setOk('WhatsApp conectado.');})}>Reverificar</Btn>
 <Btn busy={act.busy} onClick={()=>run(async()=>{setGroups(await api<Group[]>('GET',`${ctx.base}/whatsapp/groups`));})}>Listar meus grupos</Btn>
 <Btn kind="danger" onClick={()=>{if(window.confirm('Remover a conexão e desabilitar os destinos WhatsApp?'))run(async()=>{await api('DELETE',`${ctx.base}/connections/evolution`);setQr(null);setGroups([]);});}}>Remover conexão</Btn></div>}
 {qr && <img src={qr} alt="QR Code para conectar WhatsApp" className="mt-4 h-64 w-64 max-w-full bg-white p-3" />}
 {groups.length>0 && <ul className="mt-4 space-y-3">{groups.map(g=><li key={g.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm"><span>{g.title}</span><Btn busy={act.busy} onClick={()=>{if(window.confirm('Você tem autorização para publicar ofertas neste grupo?'))run(async()=>{await api('POST',`${ctx.base}/destinations`,{channel:'whatsapp',chat:g.id,authorized:true});setOk('Grupo verificado. Habilite-o na lista de destinos.');});}}>Autorizar grupo</Btn></li>)}</ul>}</> : <p className="mt-3 text-xs text-slate-500">Somente o proprietário pode configurar o WhatsApp.</p>}</Card>;
}

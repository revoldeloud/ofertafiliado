import { useEffect, useState } from 'react';
import type { Ctx } from '../types';
import { api } from '../api';
import { Card, Btn, Notice, Badge, useAction } from '../ui';
import { errorText } from '../messages';

type Group={id:string;title:string};
type State={state:string;qr?:string;error?:string};
export default function WhatsApp({ctx,refresh}:{ctx:Ctx;refresh:()=>void}) {
 const [state,setState]=useState<State>({state:'stopped'}),[groups,setGroups]=useState<Group[]>([]),[ok,setOk]=useState(''),[risk,setRisk]=useState(false);
 const act=useAction();
 const run=(fn:()=>Promise<void>)=>act.run(async()=>{setOk('');await fn();refresh();});
 const base=`${ctx.base}/whatsapp`;
 useEffect(()=>{
  if(!ctx.isOwner||!['connecting','waiting_for_qr'].includes(state.state))return;
  let active=true;
  const timer=window.setInterval(()=>{void api<State>('GET',`${base}/state`).then(next=>{if(active)setState(next);}).catch(()=>{});},3000);
  return ()=>{active=false;window.clearInterval(timer);};
 },[base,ctx.isOwner,state.state]);
 return <Card className="mt-4"><div className="flex items-center justify-between"><h2 className="font-semibold">WhatsApp · Cloudflare</h2><Badge status={state.state==='connected'?'verified':state.state==='waiting_for_qr'?'configured':state.state} /></div>
 <p className="mt-2 text-xs leading-5 text-slate-400">Conexão não oficial via Baileys executada no Cloudflare Durable Objects. Pode desconectar ou sofrer restrições do WhatsApp. Autorize somente grupos que aceitaram receber ofertas.</p>
 {act.error&&<Notice kind="error">{errorText(act.error)}</Notice>}{ok&&<Notice kind="ok">{ok}</Notice>}{state.error&&<p className="mt-2 text-xs text-amber-200">{errorText(state.error)}</p>}
 {ctx.isOwner&&<><label className="mt-4 flex items-start gap-2 text-xs text-slate-400"><input type="checkbox" checked={risk} onChange={e=>setRisk(e.target.checked)} />Entendo que Baileys usa um protocolo não oficial; o WhatsApp pode desconectar ou restringir a conta. Autorizo vincular minha conta.</label><div className="mt-3 flex flex-wrap gap-2"><Btn disabled={!risk} busy={act.busy} kind="primary" onClick={()=>run(async()=>{const s=await api<State>('POST',`${base}/qr`,{unofficial_risk_accepted:true});setState(s);setOk(s.state==='connected'?'WhatsApp já está conectado.':s.qr?'Escaneie o QR Code com o WhatsApp.':'Preparando o pareamento; atualize o estado em alguns segundos.');})}>Conectar / gerar QR</Btn>
 <Btn busy={act.busy} onClick={()=>run(async()=>{const s=await api<State>('GET',`${base}/state`);setState(s);setOk(s.state==='connected'?'WhatsApp conectado.':'Estado atualizado.');})}>Atualizar estado</Btn>
 <Btn busy={act.busy} onClick={()=>run(async()=>{setGroups(await api<Group[]>('GET',`${base}/groups`));})}>Listar grupos</Btn>
 <Btn kind="danger" busy={act.busy} onClick={()=>{if(window.confirm('Desconectar e apagar a sessão WhatsApp salva no Cloudflare?'))run(async()=>{await api('DELETE',`${base}/session`);setState({state:'stopped'});setGroups([]);setOk('Sessão removida.');});}}>Desconectar e apagar sessão</Btn></div>
 {state.qr&&<img src={state.qr} alt="QR Code para vincular o WhatsApp" className="mt-4 h-64 w-64 max-w-full bg-white p-3" />}
 {groups.length>0&&<ul className="mt-4 space-y-3">{groups.map(g=><li key={g.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm"><span>{g.title}</span><Btn busy={act.busy} onClick={()=>{if(window.confirm(`Você confirma que o grupo “${g.title}” autorizou receber publicações?`))run(async()=>{await api('POST',`${ctx.base}/destinations`,{channel:'whatsapp',chat:g.id,authorized:true});setOk('Grupo autorizado. Configure limites na seção Canais.');});}}>Autorizar grupo</Btn></li>)}</ul>}</>}
 {!ctx.isOwner&&<p className="mt-3 text-xs text-slate-500">Somente o proprietário pode configurar o WhatsApp.</p>}</Card>;
}

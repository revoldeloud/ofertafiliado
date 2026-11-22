import { useEffect, useState } from 'react';
import type { Ctx } from '../types';
import { api } from '../api';
import { Card, Btn, Notice, Badge, useAction } from '../ui';
import { errorText } from '../messages';

type Group={id:string;title:string};
type State={state:string;qr?:string;pairing_code?:string;error?:string};
export default function WhatsApp({ctx,refresh}:{ctx:Ctx;refresh:()=>void}) {
 const [state,setState]=useState<State>({state:'stopped'}),[groups,setGroups]=useState<Group[]>([]),[ok,setOk]=useState(''),[risk,setRisk]=useState(false),[phone,setPhone]=useState('');
 const act=useAction();
 const run=(fn:()=>Promise<void>)=>act.run(async()=>{setOk('');await fn();refresh();});
 const base=`${ctx.base}/whatsapp`;
 useEffect(()=>{
  if(!ctx.isOwner||!['connecting','waiting_for_qr','waiting_for_pairing_code'].includes(state.state))return;
  let active=true;
  const timer=window.setInterval(()=>{void api<State>('GET',`${base}/state`).then(next=>{if(active)setState(next);}).catch(()=>{});},3000);
  return ()=>{active=false;window.clearInterval(timer);};
 },[base,ctx.isOwner,state.state]);
 return <Card className="mt-4"><div className="flex items-center justify-between"><h2 className="font-semibold">WhatsApp · Cloudflare</h2><Badge status={state.state==='connected'?'verified':state.state==='waiting_for_qr'?'configured':state.state} /></div>
 <p className="mt-2 text-xs leading-5 text-slate-400">Conexão não oficial via Baileys executada no Cloudflare Durable Objects. Pode desconectar ou sofrer restrições do WhatsApp. Autorize somente grupos que aceitaram receber ofertas.</p>
 {act.error&&<Notice kind="error">{errorText(act.error)}</Notice>}{ok&&<Notice kind="ok">{ok}</Notice>}{state.error&&<p className="mt-2 text-xs text-amber-200" role="alert">{errorText(state.error)}</p>}{state.state==='connecting'&&<p className="mt-3 text-xs text-amber-200" role="status">Conectando ao WhatsApp; o código/QR ainda não foi confirmado pelo servidor.</p>}{state.state==='closed'&&!state.error&&<p className="mt-2 text-xs text-amber-200" role="alert">A conexão foi encerrada sem gerar código. Atualize o estado ou tente parear novamente.</p>}
 {ctx.isOwner&&<><label className="mt-4 flex items-start gap-2 text-xs text-slate-400"><input type="checkbox" checked={risk} onChange={e=>setRisk(e.target.checked)} />Entendo que Baileys usa um protocolo não oficial; o WhatsApp pode desconectar ou restringir a conta. Autorizo vincular minha conta.</label><div className="mt-3 flex flex-wrap gap-2"><Btn disabled={!risk} busy={act.busy} kind="primary" onClick={()=>run(async()=>{const s=await api<State>('POST',`${base}/qr`,{unofficial_risk_accepted:true});setState(s);setOk(s.error?'':s.state==='connected'?'WhatsApp já está conectado.':s.qr?'Escaneie o QR Code com o WhatsApp.':'');})}>Conectar / gerar QR</Btn>
 <div className="mt-4 flex w-full flex-wrap items-end gap-2"><label className="min-w-56 flex-1 text-xs text-slate-400">Número com código do país, somente para parear<input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+55 11 99999-9999" className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-black caret-black placeholder:text-slate-500" /></label><Btn disabled={!risk||phone.replace(/\D/g,'').length<8} busy={act.busy} onClick={()=>run(async()=>{const s=await api<State>('POST',`${base}/pair`,{phone_number:phone,unofficial_risk_accepted:true});setState(s);setOk(s.error?'':s.pairing_code?'Digite este código no WhatsApp em Aparelhos conectados.':'');})}>Enviar código por telefone</Btn></div>
 <Btn busy={act.busy} onClick={()=>run(async()=>{const s=await api<State>('GET',`${base}/state`);setState(s);setOk(s.state==='connected'?'WhatsApp conectado.':'');})}>Atualizar estado</Btn>
 <Btn busy={act.busy} onClick={()=>run(async()=>{setGroups(await api<Group[]>('GET',`${base}/groups`));})}>Listar grupos</Btn>
 <Btn kind="danger" busy={act.busy} onClick={()=>{if(window.confirm('Desconectar e apagar a sessão WhatsApp salva no Cloudflare?'))run(async()=>{await api('DELETE',`${base}/session`);setState({state:'stopped'});setGroups([]);setOk('Sessão removida.');});}}>Desconectar e apagar sessão</Btn></div>
 {state.qr&&<img src={state.qr} alt="QR Code para vincular o WhatsApp" className="mt-4 h-64 w-64 max-w-full bg-white p-3" />}
 {state.pairing_code&&<div className="mt-4 rounded-xl border border-line bg-surface p-4"><p className="text-xs text-slate-400">No WhatsApp, abra Aparelhos conectados → Conectar aparelho → Conectar com número de telefone e informe este código.</p><p className="mt-2 font-mono text-2xl font-semibold tracking-[0.25em] text-white" aria-label="Código de pareamento WhatsApp">{state.pairing_code}</p></div>}
 {groups.length>0&&<ul className="mt-4 space-y-3">{groups.map(g=><li key={g.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm"><span>{g.title}</span><Btn busy={act.busy} onClick={()=>{if(window.confirm(`Você confirma que o grupo “${g.title}” autorizou receber publicações?`))run(async()=>{await api('POST',`${ctx.base}/destinations`,{channel:'whatsapp',chat:g.id,authorized:true});setOk('Grupo autorizado. Configure limites na seção Canais.');});}}>Autorizar grupo</Btn></li>)}</ul>}</>}
 {!ctx.isOwner&&<p className="mt-3 text-xs text-slate-500">Somente o proprietário pode configurar o WhatsApp.</p>}</Card>;
}

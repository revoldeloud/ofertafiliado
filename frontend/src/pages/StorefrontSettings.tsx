import {useState} from 'react';
import type {Ctx,Offer} from '../types';
import {api} from '../api';
import {useResource} from '../hooks';
import {Card,Field,Btn,Notice,inputClass,useAction} from '../ui';
export default function StorefrontSettings({ctx}:{ctx:Ctx}) {
 const config=useResource<{enabled:number;title:string}>(ctx.base+'/storefront',ctx.version);
 const offers=useResource<{items:Offer[]}>(ctx.base+'/offers',ctx.version);
 const [title,setTitle]=useState(''),[id,setId]=useState(''),[description,setDescription]=useState(''),[video,setVideo]=useState(''),[saved,setSaved]=useState('');
 const act=useAction();
 return <Card className="mt-4"><h2 className="font-semibold">Site de achadinhos</h2><p className="mt-2 text-sm text-slate-400">A vitrine acompanha automaticamente as ofertas enviadas pelas suas campanhas. Ofertas com dados há mais de 24 horas deixam de aparecer.</p>
 {act.error&&<Notice kind="error">{act.error}</Notice>}{saved&&<Notice kind="ok">{saved}</Notice>}
 <p className="my-3"><a className="text-lime underline" href={'/achados/'+ctx.orgId} target="_blank" rel="noopener noreferrer">Abrir vitrine</a> · {config.data?.enabled?'Ativada':'Desativada'}</p>
 {ctx.isOwner&&<><Field label="Nome da vitrine"><input className={inputClass} value={title||config.data?.title||''} maxLength={80} onChange={e=>setTitle(e.target.value)}/></Field>
 <div className="my-4 flex gap-3"><Btn busy={act.busy} onClick={()=>act.run(async()=>{await api('PUT',ctx.base+'/storefront',{title:title||config.data?.title||'Achadinhos',enabled:true});config.reload();setSaved('Vitrine ativada.');})}>Ativar e salvar</Btn><Btn busy={act.busy} onClick={()=>act.run(async()=>{await api('PUT',ctx.base+'/storefront',{title:title||config.data?.title||'Achadinhos',enabled:false});config.reload();setSaved('Vitrine desativada.');})}>Desativar vitrine</Btn></div>
 <h3 className="my-3 font-semibold">Descrição e vídeo do produto</h3><Field label="Produto"><select className={inputClass} value={id} onChange={e=>{setId(e.target.value);setDescription('');setVideo('');}}><option value="">Selecione</option>{offers.data?.items.map(o=><option key={o.id} value={o.id}>{o.title}</option>)}</select></Field>
 <Field label="Descrição autorizada"><textarea className={inputClass} rows={5} maxLength={10000} value={description} onChange={e=>setDescription(e.target.value)}/></Field>
 <Field label="Vídeo do produto (link YouTube autorizado)"><input className={inputClass} type="url" value={video} onChange={e=>setVideo(e.target.value)}/></Field>
 <Btn disabled={!id} busy={act.busy} onClick={()=>act.run(async()=>{await api('PUT',ctx.base+'/storefront/products/'+id,{description,video_url:video});setSaved('Conteúdo do produto salvo.');})}>Salvar conteúdo do produto</Btn></>}
 </Card>;
}

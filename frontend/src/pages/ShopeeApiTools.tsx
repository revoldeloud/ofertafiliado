import { useState, type FormEvent } from 'react';
import type { Ctx } from '../types';
import { api } from '../api';
import { Card, Btn, Field, Notice, inputClass, useAction } from '../ui';

type Operation = 'shopOfferV2'|'shopeeOfferV2'|'conversionReport'|'validatedReport'|'listItemFeeds'|'getItemFeedData'|'generateBatchShortLink';
const names: Record<Operation,string> = { shopOfferV2:'Ofertas de lojas',shopeeOfferV2:'Campanhas da Shopee',conversionReport:'Relatório de conversões',validatedReport:'Relatório validado',listItemFeeds:'Feeds disponíveis',getItemFeedData:'Dados de um feed',generateBatchShortLink:'Encurtador em lote' };
export default function ShopeeApiTools({ctx}:{ctx:Ctx}) {
  const [operation,setOperation]=useState<Operation>('shopOfferV2');
  const [fields,setFields]=useState({keyword:'',shop_id:'',validation_id:'',feed_id:'',offset:'0',limit:'20',start:'',end:'',order_status:'ALL',buyer_type:'ALL',feed_mode:'',urls:'',sub_ids:''});
  const [result,setResult]=useState<unknown>(null); const [nextQuery,setNextQuery]=useState<Record<string,unknown>|null>(null); const act=useAction();
  const field=(key:keyof typeof fields,value:string)=>setFields(v=>({...v,[key]:value}));
  const request=async(body:Record<string,unknown>)=>{
    const data=await api<unknown>('POST',`${ctx.base}/shopee-tools`,body);setResult(data);
    const page=(data&&typeof data==='object'?(data as {pageInfo?:{hasNextPage?:boolean;hasMore?:boolean;scrollId?:string|null;page?:number;offset?:number;limit?:number}}).pageInfo:null);
    if(page?.hasNextPage&&page.scrollId)setNextQuery({...body,scrollId:page.scrollId});
    else if(page?.hasNextPage&&typeof page.page==='number'&&['shopOfferV2','shopeeOfferV2'].includes(String(body.operation)))setNextQuery({...body,page:page.page+1});
    else if(page?.hasMore&&typeof page.offset==='number'&&typeof page.limit==='number')setNextQuery({...body,offset:page.offset+page.limit});
    else setNextQuery(null);
  };
  const submit=(e:FormEvent)=>{e.preventDefault();setResult(null);setNextQuery(null);void act.run(async()=>{
    const body:Record<string,unknown>={operation};
    if(['shopOfferV2','shopeeOfferV2'].includes(operation)&&fields.keyword.trim())body.keyword=fields.keyword.trim();
    if(operation==='shopOfferV2'&&fields.shop_id.trim())body.shopId=fields.shop_id.trim();
    if(operation==='conversionReport'){
      if(fields.start)body.purchaseTimeStart=Math.floor(new Date(fields.start).getTime()/1000);
      if(fields.end)body.purchaseTimeEnd=Math.floor(new Date(fields.end).getTime()/1000);
      body.orderStatus=fields.order_status; body.buyerType=fields.buyer_type;
    }
    if(operation==='validatedReport')body.validationId=fields.validation_id;
    if(operation==='listItemFeeds'&&fields.feed_mode)body.feedMode=fields.feed_mode;
    if(operation==='getItemFeedData'){body.datafeedId=fields.feed_id.trim();body.offset=Number(fields.offset);body.limit=Number(fields.limit);}
    if(operation==='generateBatchShortLink'){
      const urls=fields.urls.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
      const subIds=fields.sub_ids.split(',').map(x=>x.trim()).filter(Boolean).slice(0,5);
      body.links=urls.map(originUrl=>({originUrl,subIds}));
    }
    await request(body);
  });};
  const requiresWrite=['shopOfferV2','shopeeOfferV2','conversionReport','validatedReport','listItemFeeds','getItemFeedData','generateBatchShortLink'].includes(operation);
  return <Card className="mt-4">
    <h2 className="font-semibold">Outras ferramentas oficiais da Shopee</h2>
    <p className="mt-1 text-xs text-slate-500">Acesse ofertas de lojas e campanhas, relatórios autorizados, feeds de produtos e links curtos em lote. Os resultados são consultados na Shopee e não ficam salvos no histórico de ofertas.</p>
    {act.error&&<div className="mt-3"><Notice kind="error">{act.error}</Notice></div>}
    <form className="mt-4 space-y-3" onSubmit={submit}>
      <Field label="Recurso"><select className={inputClass} value={operation} onChange={e=>{setOperation(e.target.value as Operation);setResult(null);act.clear();}}>{Object.entries(names).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></Field>
      {(operation==='shopOfferV2'||operation==='shopeeOfferV2')&&<div className="grid gap-3 sm:grid-cols-2"><Field label={operation==='shopOfferV2'?'Nome da loja (opcional)':'Nome da campanha (opcional)'}><input className={inputClass} value={fields.keyword} onChange={e=>field('keyword',e.target.value)} /></Field>{operation==='shopOfferV2'&&<Field label="ID da loja (opcional)"><input className={inputClass} inputMode="numeric" value={fields.shop_id} onChange={e=>field('shop_id',e.target.value)} /></Field>}</div>}
      {operation==='conversionReport'&&<div className="grid gap-3 sm:grid-cols-2"><Field label="Compra a partir de"><input className={inputClass} type="datetime-local" value={fields.start} onChange={e=>field('start',e.target.value)} /></Field><Field label="Compra até"><input className={inputClass} type="datetime-local" value={fields.end} onChange={e=>field('end',e.target.value)} /></Field><Field label="Situação do pedido"><select className={inputClass} value={fields.order_status} onChange={e=>field('order_status',e.target.value)}>{['ALL','UNPAID','PENDING','COMPLETED','CANCELLED'].map(x=><option key={x}>{x}</option>)}</select></Field><Field label="Tipo de comprador"><select className={inputClass} value={fields.buyer_type} onChange={e=>field('buyer_type',e.target.value)}>{['ALL','NEW','EXISTING'].map(x=><option key={x}>{x}</option>)}</select></Field></div>}
      {operation==='validatedReport'&&<Field label="ID da validação"><input className={inputClass} inputMode="numeric" required value={fields.validation_id} onChange={e=>field('validation_id',e.target.value)} /></Field>}
      {operation==='listItemFeeds'&&<Field label="Tipo de feed"><select className={inputClass} value={fields.feed_mode} onChange={e=>field('feed_mode',e.target.value)}><option value="">Todos</option><option value="FULL">Completo</option><option value="DELTA">Atualizações</option></select></Field>}
      {operation==='getItemFeedData'&&<div className="grid gap-3 sm:grid-cols-3"><Field label="ID composto do feed"><input className={inputClass} required placeholder="ID_FULL_2026-11-19" value={fields.feed_id} onChange={e=>field('feed_id',e.target.value)} /></Field><Field label="Deslocamento"><input className={inputClass} type="number" min="0" value={fields.offset} onChange={e=>field('offset',e.target.value)} /></Field><Field label="Itens por página (máx. 500)"><input className={inputClass} type="number" min="1" max="500" value={fields.limit} onChange={e=>field('limit',e.target.value)} /></Field></div>}
      {operation==='generateBatchShortLink'&&<><Field label="Links de produtos Shopee (um por linha; até 50)"><textarea className={inputClass+' min-h-24'} required placeholder="https://shopee.com.br/product/..." value={fields.urls} onChange={e=>field('urls',e.target.value)} /></Field><Field label="Sub-IDs de rastreamento (opcional; até 5, separados por vírgula)"><input className={inputClass} value={fields.sub_ids} onChange={e=>field('sub_ids',e.target.value)} placeholder="WhatsApp, campanha" /></Field></>}
      <div className="flex items-center gap-3"><Btn type="submit" kind="primary" busy={act.busy} disabled={!ctx.canWrite||!requiresWrite|| (operation==='generateBatchShortLink'&&!fields.urls.trim())}>Consultar Shopee</Btn>{['conversionReport','validatedReport','shopOfferV2','shopeeOfferV2'].includes(operation)&&<span className="text-[10px] text-slate-500">O cursor de paginação expira em 30 segundos.</span>}</div>
    </form>
    {result!==null&&<div className="mt-4"><div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-semibold">Resposta da Shopee</h3>{nextQuery&&<Btn busy={act.busy} disabled={!ctx.canWrite} onClick={()=>void act.run(()=>request(nextQuery))}>Próxima página</Btn>}</div><pre className="max-h-[420px] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-black/20 p-3 text-[10px] text-slate-300">{JSON.stringify(result,null,2)}</pre></div>}
  </Card>;
}

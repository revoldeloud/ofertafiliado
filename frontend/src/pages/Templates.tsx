import { useEffect, useState } from 'react';
import type { Ctx } from '../types';
import { api } from '../api';
import { useResource } from '../hooks';
import { Heading, Card, Btn, Field, Notice, inputClass, useAction } from '../ui';
export default function Templates({ctx}:{ctx:Ctx}) {
 const data=useResource<{body:string;tokens:string[];custom:boolean}>(`${ctx.base}/message-template`,ctx.version);
 const [body,setBody]=useState(''),[saved,setSaved]=useState(false);const act=useAction();
 useEffect(()=>{if(data.data)setBody(data.data.body);},[data.data]);
 return <><Heading eyebrow="OPERAÇÃO / MODELOS" title="Modelos de mensagem" text="Edite uma vez. As novas publicações usam os dados reais de cada produto; mensagens já aprovadas mantêm o texto original." />
 {act.error && <Notice kind="error">{act.error}</Notice>}{saved && <Notice kind="ok">Modelo salvo. Será aplicado às próximas publicações.</Notice>}
 <Card className="mt-6"><form className="space-y-4" onSubmit={e=>{e.preventDefault();act.run(async()=>{await api('PUT',`${ctx.base}/message-template`,{body});setSaved(true);});}}>
 <Field label="Mensagem padrão" hint="Use os campos abaixo. Linhas com preço anterior, desconto ou cupom ausentes são removidas automaticamente."><textarea className={inputClass+' min-h-[330px] font-mono'} maxLength={650} value={body} disabled={!ctx.canWrite || data.loading} onChange={e=>{setBody(e.target.value);setSaved(false);}} /></Field>
 <p className="text-xs text-slate-400">Campos: {'{nome} {preco_atual} {preco_anterior} {desconto} {cupom} {link}'}. Nome, preço atual e link são obrigatórios. A identificação #publicidade é acrescentada automaticamente. “De” aparece somente quando há preço anterior comprovado no histórico. O campo cupom mostra o código fornecido pela fonte; link de resgate só pode ser exibido quando a fonte fornecer esse link.</p>
 {ctx.canWrite && <Btn type="submit" kind="primary" busy={act.busy} disabled={!body}>Salvar modelo</Btn>}</form></Card>
 {data.error && <Notice kind="error">Não foi possível carregar o modelo. Atualize a página.</Notice>}</>;
}

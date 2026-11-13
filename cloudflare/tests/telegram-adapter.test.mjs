import test from 'node:test';
import assert from 'node:assert/strict';
import {createTelegramAdapter,TelegramProviderError} from '../src/telegram-adapter.mjs';

const token='123456:abcdefghijklmnopqrstuvwxyz_123';
function fakeFetch({chat={id:-1001,title:'Ofertas',type:'channel'},member={status:'administrator',can_post_messages:true},sent={message_id:77,date:100}}={}){
  const calls=[];
  const fetchImpl=async(url,options)=>{
    const method=url.split('/').at(-1);calls.push({url,method,payload:JSON.parse(options.body)});
    const result={getMe:{id:42,is_bot:true},getChat:chat,getChatMember:member,sendMessage:sent}[method];
    return new Response(JSON.stringify({ok:true,result}),{status:200,headers:{'content-type':'application/json'}});
  };
  return {fetchImpl,calls};
}

test('verifica identidade do bot e direito de publicar no canal',async()=>{
  const {fetchImpl,calls}=fakeFetch();
  const result=await createTelegramAdapter({fetchImpl}).verifyDestination({token,chatId:'@ofertas'});
  assert.deepEqual(result,{chatId:'-1001',title:'Ofertas',type:'channel'});
  assert.deepEqual(calls.map(x=>x.method),['getMe','getChat','getChatMember']);
  assert.equal(calls[2].payload.user_id,42);
});

test('recusa canal sem permissao can_post_messages',async()=>{
  const {fetchImpl}=fakeFetch({member:{status:'administrator',can_post_messages:false}});
  await assert.rejects(createTelegramAdapter({fetchImpl}).verifyDestination({token,chatId:'@ofertas'}),e=>e.code==='DESTINATION_PERMISSION_REQUIRED');
});

test('publica com limite, sem repassar texto de erro do provedor',async()=>{
  const {fetchImpl,calls}=fakeFetch();
  const result=await createTelegramAdapter({fetchImpl}).publish({token,chatId:'@ofertas',text:'Oferta aprovada'});
  assert.deepEqual(result,{destinationId:'-1001',messageId:'77',sentAt:100});
  assert.equal(calls.at(-1).method,'sendMessage');
  assert.equal(calls.at(-1).payload.disable_web_page_preview,true);
});

test('erros de taxa preservam retry_after limitado',async()=>{
  const fetchImpl=async()=>new Response(JSON.stringify({ok:false,description:'token-sensitive details',parameters:{retry_after:90}}),{status:429});
  await assert.rejects(createTelegramAdapter({fetchImpl}).verifyDestination({token,chatId:'@ofertas'}),e=>e instanceof TelegramProviderError&&e.code==='RATE_LIMITED'&&e.retryAfterSeconds===90&&!e.message.includes('token-sensitive'));
});

test('valida credencial, destino e conteúdo antes de chamar API',async()=>{
  let calls=0;const fetchImpl=async()=>{calls++;throw Error('should not run')};
  const adapter=createTelegramAdapter({fetchImpl});
  await assert.rejects(adapter.verifyDestination({token:'invalid',chatId:'@ofertas'}),e=>e.code==='INVALID_CREDENTIAL');
  await assert.rejects(adapter.publish({token,chatId:'@bad chat',text:'ok'}),e=>e.code==='INVALID_DESTINATION');
  await assert.rejects(adapter.publish({token,chatId:'@ofertas',text:' '}),e=>e.code==='INVALID_MESSAGE');
  assert.equal(calls,0);
});

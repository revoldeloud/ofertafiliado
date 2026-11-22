import { test } from 'node:test';
import assert from 'node:assert/strict';
import { whatsappSession } from '../src/whatsapp.mjs';
import { fail } from '../src/errors.mjs';

const mock=(payload,status=200)=>({ok:status<400,status,async json(){return payload;}});
test('WhatsApp chama um Durable Object isolado por organização e encaminha QR, grupos e envio',async()=>{
 const calls=[];
 const env={WHATSAPP_SESSIONS:{idFromName(name){calls.push(['id',name]);return {name};},get(id){return {async fetch(url,init){calls.push([id.name,new URL(url).pathname,init.method,init.body]);return mock({state:'connected',message_id:'m-1'});}};}}};
 assert.equal((await whatsappSession(env,'org-A','/status')).state,'connected');
 await whatsappSession(env,'org-A','/send','POST',{jid:'12345@g.us',text:'oferta'});
 assert.deepEqual(calls.filter(x=>x[0]==='id').map(x=>x[1]),['org-A','org-A']);
 assert.equal(calls[1][0],'org-A');assert.equal(calls[1][1],'/status');
 assert.equal(calls[3][1],'/send');assert.equal(JSON.parse(calls[3][3]).text,'oferta');
});
test('WhatsApp não tenta contornar namespace ausente e propaga erro do Durable Object',async()=>{
 await assert.rejects(()=>whatsappSession({},'org-A','/status'),e=>e.code==='WHATSAPP_NOT_CONFIGURED');
 const env={WHATSAPP_SESSIONS:{idFromName:()=>({}),get:()=>({fetch:async()=>mock({error:'WHATSAPP_DISCONNECTED'},424)})}};
 await assert.rejects(()=>whatsappSession(env,'org-A','/groups'),e=>e.code==='WHATSAPP_DISCONNECTED'&&e.status===424);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {publicStore} from '../src/storefront.mjs';
test('disabled storefront does not query or expose offers',async()=>{
 let reads=0;
 const env={DB:{prepare:()=>({bind:()=>({first:async()=>{reads++;return null;}})})}};
 const r=await publicStore(new Request('https://test/achados/org-a'),env,new Date());
 assert.equal(r.status,404);assert.equal(reads,1);
});
test('public catalog scopes SQL and escapes vendor titles',async()=>{
 const calls=[];
 const env={DB:{prepare:sql=>({bind:(...args)=>{calls.push({sql,args});return {first:async()=>({title:'Loja <script>'}),all:async()=>({results:[{id:'1',title:'<script>alert(1)</script>',marketplace:'shopee',price_amount:10,currency:'BRL',affiliate_url:'https://s.shopee.com.br/example',affiliate_link_status:'source_provided',fetched_at:'2026-11-24 12:00:00'}]})};}})}};
 const r=await publicStore(new Request('https://test/achados/org-a'),env,new Date('2026-11-24T13:00:00Z'));
 const body=await r.text();assert.equal(r.status,200);assert.ok(body.includes('&lt;script&gt;'));assert.ok(!body.includes('<script>alert'));
 assert.ok(calls[1].sql.includes('j.organization_id=o.organization_id'));assert.equal(calls[1].args[0],'org-a');
 assert.ok(calls[1].sql.includes("j.status='sent'"));assert.ok(calls[1].sql.includes('julianday(o.fetched_at)'));
});

test('product detail renders authorized gallery and an embedded YouTube video while retaining search',async()=>{
 const row={id:'fone-1',title:'Fone Bluetooth',marketplace:'shopee',price_amount:45,currency:'BRL',image_url:'https://img.susercontent.com/file/capa',affiliate_url:'https://s.shopee.com.br/example',affiliate_link_status:'source_provided',fetched_at:'2026-11-24 12:00:00',gallery_json:'["https://img.susercontent.com/file/foto2"]',video_url:'https://youtu.be/dQw4w9WgXcQ'};
 const env={DB:{prepare(){return {bind(){return {first:async()=>({title:'Achados'}),all:async()=>({results:[row]})};}};}}};
 const r=await publicStore(new Request('https://test/achados/org-a/produto/fone-1?q=fone'),env,new Date('2026-11-24T13:00:00Z'));
 const body=await r.text();
 assert.equal(r.status,200);
 assert.ok(body.includes('class="slides"'));
 assert.ok(body.includes('file/capa'));
 assert.ok(body.includes('file/foto2'));
 assert.ok(body.includes('youtube-nocookie.com/embed/dQw4w9WgXcQ'));
 assert.ok(r.headers.get('content-security-policy').includes('frame-src https://www.youtube-nocookie.com'));
 assert.ok(body.includes('name="q" value="fone"'));
});

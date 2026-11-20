import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runShopeeTool } from '../src/shopee-tools.mjs';
import { saveConnection } from '../src/connections.mjs';
import { makeCtx, reject, SHOPEE } from './helpers.mjs';

const ready=async c=>saveConnection(c.env,c.deps,c.alice,'a','shopee',{app_id:SHOPEE.appId,secret:SHOPEE.secret});

test('Shopee APIs de ofertas de lojas/campanhas usam campos oficiais e preservam a paginação cursor',async()=>{
  const c=makeCtx(); await ready(c);
  c.world.shopee.results.shopOfferV2={nodes:[{shopName:'Loja'}],pageInfo:{page:1,limit:20,hasNextPage:true,scrollId:'cursor'}};
  const shop=await runShopeeTool(c.env,c.deps,c.alice,'a',{operation:'shopOfferV2',keyword:'Loja "X"',shopId:42,shopType:[1,2],isKeySeller:true,sortType:3,limit:20});
  assert.equal(shop.pageInfo.scrollId,'cursor');
  let q=JSON.parse(c.world.shopee.calls.at(-1).body).query;
  assert.ok(q.includes('shopId: 42')&&q.includes('shopType: [1,2]')&&q.includes('isKeySeller: true'));
  assert.ok(q.includes('keyword: "Loja \\"X\\""')&&q.includes('bannerInfo')&&q.includes('sellerCommCoveRatio'));
  c.world.shopee.results.shopeeOfferV2={nodes:[],pageInfo:{page:1,limit:20,hasNextPage:false,scrollId:null}};
  await runShopeeTool(c.env,c.deps,c.alice,'a',{operation:'shopeeOfferV2',keyword:'verão',sortType:2,page:2,scrollId:'abc'});
  q=JSON.parse(c.world.shopee.calls.at(-1).body).query;
  assert.ok(q.includes('sortType: 2')&&q.includes('page: 2')&&q.includes('scrollId: "abc"')&&q.includes('collectionId'));
});

test('Shopee relatórios aceitam filtros documentados, moedas/campos de comissão e validação obrigatória',async()=>{
  const c=makeCtx(); await ready(c);
  c.world.shopee.results.conversionReport={nodes:[{netCommission:'3.10'}],pageInfo:{page:1,limit:20,hasNextPage:false,scrollId:null}};
  const result=await runShopeeTool(c.env,c.deps,c.alice,'a',{operation:'conversionReport',purchaseTimeStart:1795170000,purchaseTimeEnd:1795256400,orderStatus:'COMPLETED',buyerType:'NEW',scrollId:'next'});
  assert.equal(result.nodes[0].netCommission,'3.10');
  let q=JSON.parse(c.world.shopee.calls.at(-1).body).query;
  assert.ok(q.includes('purchaseTimeStart: 1795170000')&&q.includes('orderStatus: COMPLETED')&&q.includes('buyerType: NEW'));
  assert.ok(q.includes('netCommission')&&q.includes('itemTotalCommission')&&q.includes('itemNotes'));
  await runShopeeTool(c.env,c.deps,c.alice,'a',{operation:'validatedReport',validationId:12345,limit:25});
  q=JSON.parse(c.world.shopee.calls.at(-1).body).query;
  assert.ok(q.includes('validatedReport(validationId: 12345,limit: 25)'));
  await reject(runShopeeTool(c.env,c.deps,c.alice,'a',{operation:'validatedReport'}),'INVALID_QUERY');
  await reject(runShopeeTool(c.env,c.deps,c.alice,'a',{operation:'conversionReport',orderStatus:'DROP'}),'INVALID_QUERY');
});

test('Shopee feeds lista os metadados, pagina os dados até 500 e gera 50 links curtos em lote',async()=>{
  const c=makeCtx(); await ready(c);
  c.world.shopee.results.listItemFeeds={feeds:[{datafeedId:'1_FULL_2026-11-20',totalCount:600,feedMode:'FULL'}]};
  const feeds=await runShopeeTool(c.env,c.deps,c.alice,'a',{operation:'listItemFeeds',feedMode:'FULL'});
  assert.equal(feeds.feeds.length,1);
  let q=JSON.parse(c.world.shopee.calls.at(-1).body).query;
  assert.ok(q.includes('feedMode: FULL')&&q.includes('datafeedId'));
  c.world.shopee.results.getItemFeedData={rows:[{columns:'{"couponCode":"VOLTEI10","currentPrice":12.3}',updateType:'NEW'}],pageInfo:{offset:500,limit:500,totalCount:600,hasMore:true}};
  const page=await runShopeeTool(c.env,c.deps,c.alice,'a',{operation:'getItemFeedData',datafeedId:'1_FULL_2026-11-20',offset:500});
  assert.equal(page.pageInfo.hasMore,true);
  assert.equal(page.rows[0].coupon_code,'VOLTEI10','só converte em cupom um campo real e identificado no feed');
  q=JSON.parse(c.world.shopee.calls.at(-1).body).query;
  assert.ok(q.includes('offset: 500')&&q.includes('limit: 500'));
  await reject(runShopeeTool(c.env,c.deps,c.alice,'a',{operation:'getItemFeedData',datafeedId:'bad',offset:-1}),'INVALID_QUERY');
  const links=Array.from({length:50},(_,i)=>({originUrl:`https://shopee.com.br/product/1/${i+1}`,subIds:['whatsapp']}));
  c.world.shopee.results.generateBatchShortLink={total:50,successCount:49,links:[]};
  const batch=await runShopeeTool(c.env,c.deps,c.alice,'a',{operation:'generateBatchShortLink',links});
  assert.equal(batch.successCount,49);
  q=JSON.parse(c.world.shopee.calls.at(-1).body).query;
  assert.equal((q.match(/originUrl:/g)||[]).length,50);
  await reject(runShopeeTool(c.env,c.deps,c.alice,'a',{operation:'generateBatchShortLink',links:[{originUrl:'https://example.com/'}]}),'INVALID_QUERY');
  await reject(runShopeeTool(c.env,c.deps,c.viewer,'a',{operation:'listItemFeeds'}),'FORBIDDEN');
});

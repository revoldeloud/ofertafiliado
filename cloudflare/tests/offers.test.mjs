import test from 'node:test';
import assert from 'node:assert/strict';
import {filterOffers,normalizeOffer,OfferError} from '../src/offers.mjs';

const hosts=['shopee.com.br','mercadolivre.com.br'];
test('normaliza metadados sem inventar preço, comissão ou link',()=>{
  const offer=normalizeOffer({externalId:'p1',title:'Cafeteira',priceAmount:null,commission:40,affiliateUrl:'https://fake.test/x',productUrl:'https://shopee.com.br/p1'},{marketplace:'shopee',allowedHosts:hosts,fetchedAt:'2026-11-13T12:00:00Z'});
  assert.equal(offer.priceAmount,null);assert.equal(offer.affiliateUrl,null);assert.equal(offer.affiliateLinkStatus,'unverified');assert.equal(offer.source,'shopee');
});
test('só conserva URL https no host permitido e link afiliado explicitamente verificado',()=>{
  const offer=normalizeOffer({externalId:'p1',title:'Café',productUrl:'http://shopee.com.br/p1',affiliateUrl:'https://shopee.com.br/a',affiliateLinkStatus:'verified'},{marketplace:'shopee',allowedHosts:hosts});
  assert.equal(offer.productUrl,null);assert.equal(offer.affiliateUrl,'https://shopee.com.br/a');
});
test('recusa valores comerciais e timestamp inválidos',()=>{
  assert.throws(()=>normalizeOffer({externalId:'p',title:'X',priceAmount:-1},{marketplace:'shopee',allowedHosts:hosts}),e=>e.code==='INVALID_PRICE');
  assert.throws(()=>normalizeOffer({externalId:'p',title:'X'},{marketplace:'shopee',allowedHosts:hosts,fetchedAt:'yesterday-ish'}),e=>e.code==='INVALID_TIMESTAMP');
});
test('filtra por palavra, marketplace, preço e deduplica IDs repetidos',()=>{
  const offers=[
    {marketplace:'shopee',externalId:'1',title:'Cafeteira elétrica',priceAmount:120},
    {marketplace:'shopee',externalId:'1',title:'Duplicada',priceAmount:100},
    {marketplace:'mercado_livre',externalId:'2',title:'Café moído',priceAmount:40},
    {marketplace:'shopee',externalId:'3',title:'Liquidificador',priceAmount:80},
  ];
  const result=filterOffers(offers,{marketplace:'shopee',keywords:['cafe'],minPrice:50,maxPrice:200});
  assert.deepEqual(result.map(x=>x.externalId),['1']);
});
test('regra inválida falha explicitamente',()=>assert.throws(()=>filterOffers([],{minPrice:100,maxPrice:5}),OfferError));

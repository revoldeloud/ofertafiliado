/** Provider-neutral validation and deterministic campaign filtering.
 * This module performs no network requests and cannot manufacture affiliate links. */
export class OfferError extends Error {
  constructor(code){super(code);this.code=code;}
}
const fail=code=>{throw new OfferError(code)};
const text=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=max?value.trim():null;
function safeProductUrl(value,allowedHosts){
  if(value==null)return null;
  try{const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password||!allowedHosts.includes(url.hostname))return null;return url.toString()}catch{return null}
}
export function normalizeOffer(raw,{marketplace,allowedHosts,fetchedAt=new Date().toISOString()}={}){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||!['shopee','mercado_livre'].includes(marketplace)||!Array.isArray(allowedHosts))fail('INVALID_OFFER');
  const externalId=text(String(raw.externalId??''),128),title=text(raw.title,300);
  if(!externalId||!title)fail('INVALID_OFFER');
  let priceAmount=null;
  if(raw.priceAmount!==null&&raw.priceAmount!==undefined){if(typeof raw.priceAmount!=='number'||!Number.isFinite(raw.priceAmount)||raw.priceAmount<0)fail('INVALID_PRICE');priceAmount=raw.priceAmount;}
  const currency=raw.currency==null?null:typeof raw.currency==='string'?raw.currency.toUpperCase():null;
  if(raw.currency!=null&&(typeof raw.currency!=='string'||!/^[A-Z]{3}$/.test(currency)))fail('INVALID_PRICE');
  const productUrl=safeProductUrl(raw.productUrl,allowedHosts);
  const affiliateUrl=raw.affiliateLinkStatus==='verified'?safeProductUrl(raw.affiliateUrl,allowedHosts):null;
  const affiliateLinkStatus=affiliateUrl?'verified':raw.affiliateLinkStatus==='unsupported'?'unsupported':'unverified';
  const timestamp=Date.parse(fetchedAt);if(!Number.isFinite(timestamp))fail('INVALID_TIMESTAMP');
  return {marketplace,externalId,title,priceAmount,currency,productUrl,affiliateUrl,affiliateLinkStatus,source:marketplace,fetchedAt:new Date(timestamp).toISOString()};
}

const searchText=value=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
export function filterOffers(offers,rule){
  if(!Array.isArray(offers)||!rule||typeof rule!=='object')fail('INVALID_RULE');
  const keywords=Array.isArray(rule.keywords)?rule.keywords.map(k=>text(k,80)).filter(Boolean).map(searchText):[];
  if(keywords.length>30||rule.minPrice!=null&&(!Number.isFinite(rule.minPrice)||rule.minPrice<0)||rule.maxPrice!=null&&(!Number.isFinite(rule.maxPrice)||rule.maxPrice<0)||rule.minPrice!=null&&rule.maxPrice!=null&&rule.minPrice>rule.maxPrice)fail('INVALID_RULE');
  const seen=new Set(),out=[];
  for(const offer of offers){
    if(!offer||!['shopee','mercado_livre'].includes(offer.marketplace)||typeof offer.externalId!=='string'||typeof offer.title!=='string')continue;
    const key=`${offer.marketplace}:${offer.externalId}`;if(seen.has(key))continue;
    if(rule.marketplace&&offer.marketplace!==rule.marketplace)continue;
    const haystack=searchText(`${offer.title} ${offer.description||''}`);
    if(keywords.length&&!keywords.some(keyword=>haystack.includes(keyword)))continue;
    if(rule.minPrice!=null&&(offer.priceAmount==null||offer.priceAmount<rule.minPrice))continue;
    if(rule.maxPrice!=null&&(offer.priceAmount==null||offer.priceAmount>rule.maxPrice))continue;
    seen.add(key);out.push(offer);
  }
  return out;
}

import { fail } from './errors.mjs';
import { requireRole } from './guards.mjs';
import { auditNow } from './audit.mjs';
import { getCredentials } from './connections.mjs';
import { shopeeRequest } from './adapters/shopee.mjs';
import { isAllowedUrl } from './urls.mjs';

const ENUMS = {
  conversionStatus: ['ALL','PENDING','COMPLETED','CANCELLED'],
  categoryType: ['ALL','MP','DP'], orderStatus: ['ALL','UNPAID','PENDING','COMPLETED','CANCELLED'],
  buyerType: ['ALL','NEW','EXISTING'], productType: ['ALL','MP','DP'],
  fraudStatus: ['ALL','UNVERIFIED','VERIFIED','FRAUD'], device: ['ALL','APP','WEB'],
  attributionType: ['ORDERED_IN_SAME_SHOP','ORDERED_IN_DIFFERENT_SHOP'],
  campaignType: ['ALL','SELLER_OPEN_CAMPAIGN','SELLER_TARGET_CAMPAIGN','MCN_CAMPAIGN','NON_SELLER_CAMPAIGN'],
};
const clean = (s, max = 160) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max);
const int = (v, min = 0, max = 9_000_000_000_000_000) => Number.isSafeInteger(Number(v)) && Number(v) >= min && Number(v) <= max;
const enumArg = (input, key, args) => {
  const value = input[key]; if (value == null || value === '') return;
  if (!ENUMS[key]?.includes(value)) fail('INVALID_QUERY',400);
  args.push(`${key}: ${value}`);
};
const stringArg = (input, key, args, max = 160) => {
  if (input[key] == null || input[key] === '') return;
  const value = clean(input[key], max); if (!value) fail('INVALID_QUERY',400);
  args.push(`${key}: ${JSON.stringify(value)}`);
};
const numberArg = (input, key, args, required = false) => {
  if (input[key] == null || input[key] === '') { if (required) fail('INVALID_QUERY',400); return; }
  if (!int(input[key])) fail('INVALID_QUERY',400);
  args.push(`${key}: ${Number(input[key])}`);
};
function pageArgs(input, args, max = 50, withPage = false) {
  const limit = input.limit == null ? 20 : Number(input.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > max) fail('INVALID_QUERY',400);
  args.push(`limit: ${limit}`);
  if (withPage && input.page != null) {
    if (!int(input.page, 1, 1000)) fail('INVALID_QUERY', 400);
    args.push(`page: ${Number(input.page)}`);
  }
  if (input.scrollId) args.push(`scrollId: ${JSON.stringify(clean(input.scrollId,1024))}`);
}
const REPORT_FIELDS = `clickTime purchaseTime conversionId shopeeCommissionCapped sellerCommission totalCommission netCommission mcnManagementFeeRate mcnManagementFee mcnContractId linkedMcnName buyerType utmContent device productType referrer campaignPartnerName campaignType orders { orderId shopType orderStatus items { shopId shopName completeTime promotionId modelId itemId itemName itemPrice displayItemStatus actualAmount refundAmount qty imageUrl itemTotalCommission itemSellerCommission itemSellerCommissionRate itemShopeeCommissionCapped itemShopeeCommissionRate itemNotes globalCategoryLv1Name globalCategoryLv2Name globalCategoryLv3Name fraudStatus fraudReason attributionType channelType campaignPartnerName campaignType } }`;

function operationQuery(input) {
  const args = [];
  if (input.operation === 'shopOfferV2') {
    stringArg(input,'keyword',args,120); stringArg(input,'sellerCommCoveRatio',args,20); numberArg(input,'shopId',args);
    numberArg(input,'sortType',args); if (input.sortType != null && ![1,2,3].includes(Number(input.sortType))) fail('INVALID_QUERY',400);
    if (Array.isArray(input.shopType) && input.shopType.length) {
      if (input.shopType.length > 4 || !input.shopType.every(x=>[0,1,2,3].includes(x))) fail('INVALID_QUERY',400);
      args.push(`shopType: [${input.shopType.join(',')}]`);
    }
    if (input.isKeySeller != null) { if(typeof input.isKeySeller!=='boolean')fail('INVALID_QUERY',400); args.push(`isKeySeller: ${input.isKeySeller}`); }
    pageArgs(input,args,50,true); const q=`query { shopOfferV2(${args.join(',')}) { nodes { commissionRate imageUrl offerLink originalLink shopId shopName periodStartTime periodEndTime ratingStar shopType remainingBudget sellerCommCoveRatio bannerInfo { count banners { fileName imageHeight imageWidth imageSize imageUrl } } } pageInfo { page limit hasNextPage scrollId } } }`;
    return { q, key:'shopOfferV2' };
  }
  if (input.operation === 'shopeeOfferV2') {
    stringArg(input,'keyword',args,120); numberArg(input,'sortType',args); if(input.sortType!=null && ![1,2].includes(Number(input.sortType)))fail('INVALID_QUERY',400);
    pageArgs(input,args,50,true); const q=`query { shopeeOfferV2(${args.join(',')}) { nodes { commissionRate imageUrl offerLink originalLink offerName offerType categoryId collectionId periodStartTime periodEndTime } pageInfo { page limit hasNextPage scrollId } } }`;
    return { q,key:'shopeeOfferV2' };
  }
  if (input.operation === 'conversionReport') {
    for (const k of ['purchaseTimeStart','purchaseTimeEnd','completeTimeStart','completeTimeEnd','shopId','conversionId','checkoutId','productId','categoryLv1Id','categoryLv2Id','categoryLv3Id']) numberArg(input,k,args);
    for (const k of ['shopName','orderId','productName','campaignPartnerName']) stringArg(input,k,args,k==='productName'?200:160);
    for (const k of ['conversionStatus','categoryType','orderStatus','buyerType','productType','fraudStatus','device','attributionType','campaignType']) enumArg(input,k,args);
    if(input.shopType!=null && !['ALL','SHOPEE_MALL_CB','SHOPEE_MALL_NON_CB','C2C_CB','C2C_NON_CB','PREFERRED_CB','PREFERRED_NON_CB'].includes(input.shopType))fail('INVALID_QUERY',400);
    if(input.shopType)args.push(`shopType: ${input.shopType}`);
    pageArgs(input,args,100); const q=`query { conversionReport(${args.join(',')}) { nodes { ${REPORT_FIELDS} } pageInfo { page limit hasNextPage scrollId } } }`;
    return { q,key:'conversionReport' };
  }
  if (input.operation === 'validatedReport') {
    numberArg(input,'validationId',args,true); pageArgs(input,args,100);
    const q=`query { validatedReport(${args.join(',')}) { nodes { ${REPORT_FIELDS} } pageInfo { page limit hasNextPage scrollId } } }`;
    return { q,key:'validatedReport' };
  }
  if (input.operation === 'listItemFeeds') {
    if(input.feedMode!=null && !['FULL','DELTA'].includes(input.feedMode))fail('INVALID_QUERY',400);
    const a=input.feedMode?`(feedMode: ${input.feedMode})`:'';
    return {q:`query { listItemFeeds${a} { feeds { datafeedId referenceId datafeedName description totalCount date feedMode } } }`,key:'listItemFeeds'};
  }
  if (input.operation === 'getItemFeedData') {
    const feed=clean(input.datafeedId,128); if(!/^[A-Za-z0-9_-]+_(FULL|DELTA)_(?:\d{8}|\d{4}-\d{2}-\d{2})$/.test(feed))fail('INVALID_QUERY',400);
    const offset=input.offset==null?0:Number(input.offset), limit=input.limit==null?500:Number(input.limit);
    if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>500)fail('INVALID_QUERY',400);
    const q=`query { getItemFeedData(datafeedId: ${JSON.stringify(feed)}, offset: ${offset}, limit: ${limit}) { rows { columns updateType } pageInfo { offset limit totalCount hasMore } } }`;
    return {q,key:'getItemFeedData'};
  }
  if (input.operation === 'generateBatchShortLink') {
    if(!Array.isArray(input.links)||input.links.length<1||input.links.length>50)fail('INVALID_QUERY',400);
    const links=input.links.map(x=>{
      if(!x||!isAllowedUrl(x.originUrl,'shopee_link'))fail('INVALID_QUERY',400);
      const subIds=[...new Set((Array.isArray(x.subIds)?x.subIds:[]).map(v=>clean(v,50)).filter(Boolean))].slice(0,5);
      return `{ originUrl: ${JSON.stringify(x.originUrl)}${subIds.length?`, subIds: [${subIds.map(JSON.stringify).join(',')}]`:''} }`;
    });
    return {q:`mutation { generateBatchShortLink(input: { links: [${links.join(',')}] }) { total successCount links { originUrl shortLink longLink success errorMessage } } }`,key:'generateBatchShortLink'};
  }
  fail('INVALID_QUERY',400);
}

function feedCoupon(columns) {
  let values=columns;
  if(typeof values==='string')try{values=JSON.parse(values);}catch{return null;}
  const entries=Array.isArray(values)?values.map(x=>[x?.name??x?.key??x?.column,x?.value??x?.val]):Object.entries(values&&typeof values==='object'?values:{});
  const entry=entries.find(([key,value])=>/^(coupon|voucher)[_-]?code$/i.test(String(key))&&(typeof value==='string'||typeof value==='number'));
  return entry?clean(entry[1],80)||null:null;
}

export async function runShopeeTool(env,deps,identity,org,input={}) {
  await requireRole(env.DB,identity,org,'write');
  const {app_id,secret}=await getCredentials(env,org,'shopee');
  const {q,key}=operationQuery(input);
  const result=await shopeeRequest({env,deps,appId:app_id,secret,query:q});
  const payload=result?.data?.[key];
  if(!payload)fail('PROVIDER_FAILURE',502);
  await env.DB.batch([auditNow(env.DB,org,identity.userId,`shopee.${key}`,'operation',key)]);
  if(key==='getItemFeedData'&&Array.isArray(payload.rows))return {...payload,rows:payload.rows.map(row=>({...row,coupon_code:feedCoupon(row.columns)}))};
  return payload;
}

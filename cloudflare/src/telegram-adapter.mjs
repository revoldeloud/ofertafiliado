/** Official Telegram Bot API adapter. Keep bot tokens server-side and never
 * expose this primitive as an unauthenticated HTTP endpoint. */
const api='https://api.telegram.org';
const tokenPattern=/^[0-9]{6,}:[A-Za-z0-9_-]{20,}$/;
const safeChat=value=>typeof value==='string'&&value.length<=128&&!/[\u0000-\u0020]/.test(value);

export class TelegramProviderError extends Error {
  constructor(code,{retryAfterSeconds}={}){super(code);this.name='TelegramProviderError';this.code=code;this.retryAfterSeconds=retryAfterSeconds;}
}

function validateToken(token){if(typeof token!=='string'||!tokenPattern.test(token))throw new TelegramProviderError('INVALID_CREDENTIAL');}
function validateChat(chatId){if(!safeChat(chatId)||chatId.length===0)throw new TelegramProviderError('INVALID_DESTINATION');}

async function callTelegram(token,method,payload,fetchImpl){
  let response;
  try{
    response=await fetchImpl(`${api}/bot${token}/${method}`,{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload),
      redirect:'error',signal:AbortSignal.timeout(8000),
    });
  }catch{throw new TelegramProviderError('PROVIDER_UNAVAILABLE');}
  let result;try{result=await response.json()}catch{throw new TelegramProviderError('INVALID_PROVIDER_RESPONSE');}
  if(!response.ok||result?.ok!==true){
    if(response.status===429){const seconds=result?.parameters?.retry_after;throw new TelegramProviderError('RATE_LIMITED',{retryAfterSeconds:Number.isInteger(seconds)?Math.min(86400,Math.max(1,seconds)):60});}
    if(response.status===401)throw new TelegramProviderError('INVALID_CREDENTIAL');
    if(response.status>=500)throw new TelegramProviderError('PROVIDER_UNAVAILABLE');
    throw new TelegramProviderError('PROVIDER_REJECTED');
  }
  return result.result;
}

/** The caller owns approval, tenant authorization, deduplication, and audit.
 * Telegram's sendMessage does not accept a caller idempotency key; do not retry
 * an ambiguous timeout automatically or claim exactly-once delivery. */
export function createTelegramAdapter({fetchImpl=fetch}={}){
  return {
    async verifyDestination({token,chatId}){
      validateToken(token);validateChat(chatId);
      const [bot,chat]=await Promise.all([
        callTelegram(token,'getMe',{},fetchImpl),
        callTelegram(token,'getChat',{chat_id:chatId},fetchImpl),
      ]);
      if(!bot?.id||!chat?.id)throw new TelegramProviderError('INVALID_PROVIDER_RESPONSE');
      const member=await callTelegram(token,'getChatMember',{chat_id:chat.id,user_id:bot.id},fetchImpl);
      const channel=chat.type==='channel';
      const canSend=member.status==='administrator'
        ? (!channel||member.can_post_messages===true)
        : (!channel&&member.status==='member'&&member.can_send_messages!==false);
      if(!canSend)throw new TelegramProviderError('DESTINATION_PERMISSION_REQUIRED');
      return {chatId:String(chat.id),title:typeof chat.title==='string'?chat.title:null,type:chat.type};
    },
    async publish({token,chatId,text}){
      validateToken(token);validateChat(chatId);
      if(typeof text!=='string'||text.trim().length===0||text.length>4096)throw new TelegramProviderError('INVALID_MESSAGE');
      const destination=await this.verifyDestination({token,chatId});
      const message=await callTelegram(token,'sendMessage',{chat_id:destination.chatId,text,disable_web_page_preview:true},fetchImpl);
      if(!message?.message_id)throw new TelegramProviderError('INVALID_PROVIDER_RESPONSE');
      return {destinationId:destination.chatId,messageId:String(message.message_id),sentAt:message.date||null};
    },
  };
}

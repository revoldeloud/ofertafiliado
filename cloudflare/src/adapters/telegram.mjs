import { fail } from '../errors.mjs';
import { providerBase } from '../deps.mjs';

/** Classifica falhas da Bot API. `definite` = a mensagem certamente NÃO foi entregue (seguro tentar de novo). */
export function classify(status, body) {
  const desc = String(body?.description || '').toLowerCase();
  const retryAfter = Number(body?.parameters?.retry_after) || null;
  if (status === 429) return { code: 'RATE_LIMITED', retryable: true, definite: true, retryAfter };
  if (status === 401) return { code: 'UNAUTHORIZED', retryable: false, definite: true };
  if (status === 403 || (status === 400 && /chat not found|bot was kicked|not enough rights|have no rights|chat_write_forbidden|user is deactivated/.test(desc))) return { code: 'DESTINATION_REJECTED', retryable: false, definite: true };
  if (status === 400 && /photo|http url|web page content|wrong file|image/.test(desc)) return { code: 'BAD_IMAGE', retryable: false, definite: true };
  if (status >= 400 && status < 500) return { code: 'REQUEST_REJECTED', retryable: false, definite: true };
  return { code: 'UNKNOWN_DELIVERY', retryable: false, definite: false };
}
export class TelegramError extends Error {
  constructor(info) { super(info.code); this.info = info; this.code = info.code; }
}
async function call(env, deps, token, method, payload) {
  let res, body;
  try {
    res = await deps.fetch(`${providerBase(env, 'TELEGRAM')}/bot${token}/${method}`, {
      method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(15000),
    });
  } catch { throw new TelegramError({ code: 'UNKNOWN_DELIVERY', retryable: false, definite: false }); }
  try { body = await res.json(); } catch { body = null; }
  if (res.status >= 300 && res.status < 400) throw new TelegramError({ code: 'PROVIDER_FAILURE', retryable: false, definite: true });
  if (!res.ok || !body || body.ok !== true) throw new TelegramError(classify(res.status, body));
  return body.result;
}
export const getMe = (env, deps, token) => call(env, deps, token, 'getMe', {});
export const getChat = (env, deps, token, chat) => call(env, deps, token, 'getChat', { chat_id: chat });
export const getChatMember = (env, deps, token, chat, userId) => call(env, deps, token, 'getChatMember', { chat_id: chat, user_id: userId });
export const sendMessage = (env, deps, token, chat, text) => call(env, deps, token, 'sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: false });
export const sendPhoto = (env, deps, token, chat, photo, caption) => call(env, deps, token, 'sendPhoto', { chat_id: chat, photo, caption, parse_mode: 'HTML' });

/** O bot só pode publicar onde é admin com permissão de postar (canal) ou membro apto a enviar (grupo). */
export function canPost(chatType, member) {
  if (!member) return false;
  if (member.status === 'creator') return true;
  if (chatType === 'channel') return member.status === 'administrator' && member.can_post_messages !== false;
  if (member.status === 'administrator') return true;
  if (member.status === 'member') return true;
  return member.status === 'restricted' && member.can_send_messages === true;
}
/** Verifica acesso ao destino; devolve { chatId, title, type } ou lança TelegramError/DomainError. */
export async function verifyDestination(env, deps, token, chatRef) {
  const [me, chat] = await Promise.all([getMe(env, deps, token), getChat(env, deps, token, chatRef)]);
  if (!['channel', 'group', 'supergroup'].includes(chat.type)) fail('DESTINATION_TYPE_UNSUPPORTED', 422);
  const member = await getChatMember(env, deps, token, chat.id, me.id);
  if (!canPost(chat.type, member)) fail('DESTINATION_NO_PERMISSION', 422);
  return { chatId: String(chat.id), title: String(chat.title || '').slice(0, 200) || null, type: chat.type };
}


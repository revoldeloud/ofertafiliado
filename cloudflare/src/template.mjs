import { parseTs } from './time.mjs';

const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export const brl = (n) => 'R$ ' + n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d),)/g, '.');

/** Horário de Brasília (UTC-3 fixo; Brasil sem horário de verão desde 2019). */
export function brasilia(date) {
  const d = new Date(date.getTime() - 3 * 3_600_000), p = (n) => String(n).padStart(2, '0');
  return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
}
const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** HTML restrito para a Bot API do Telegram.
 * O preço "De" vem SOMENTE de uma observação histórica feita pela própria
 * aplicação do priceMin da Shopee (nunca priceMax ou cálculo por desconto).
 * O mínimo do produto não garante a mesma variante/SKU. */
export function renderMessage(offer, template = null) {
  if (template) return renderCustom(offer,template);

  const title = escapeHtml(clean(offer.title, 180));
  const price = Number(offer.price_amount);
  const previous = offer.previous_price_amount == null ? null : Number(offer.previous_price_amount);
  const observedAt = offer.previous_price_observed_at;
  const hasPrevious = previous !== null && Number.isFinite(previous) && previous > price && !!observedAt;
  const coupon = clean(offer.coupon_code ?? offer.coupon, 80);
  const rate = Number(offer.discount_rate);
  const lines = ['🔥 <b>OFERTA IMPERDÍVEL!</b>', '', '🛍 <b>' + title + '</b>', ''];
  if (hasPrevious) lines.push('❌ <b>De (monitorado):</b> <s>' + brl(previous) + '</s>');
  lines.push('🔥 <b>Por:</b> <b>' + brl(price) + '</b>');
  if (rate > 0 && rate <= 100) lines.push('🏷 <b>Desconto informado pela fonte:</b> ' + Math.round(rate) + '%');
  if (coupon) lines.push('🎟 <b>Cupom:</b> <code>' + escapeHtml(coupon) + '</code>');
  lines.push('', '🔗 <b>Link do produto:</b>', escapeHtml(offer.affiliate_url));
  if (hasPrevious) lines.push('', '📉 Preço anterior observado em ' + brasilia(parseTs(observedAt)) + ' (menor preço do produto; variações podem mudar).');
  lines.push('', '📅 Consultado em ' + brasilia(parseTs(offer.fetched_at)) + ' (Brasília).', '#publicidade — preço e disponibilidade podem mudar.');
  return lines.join('\n');
}


function renderCustom(offer,template) {
  const previous=Number(offer.previous_price_amount), price=Number(offer.price_amount), rate=Number(offer.discount_rate);
  const data={nome:escapeHtml(clean(offer.title,180)),preco_atual:brl(price),
    preco_anterior:previous>price && offer.previous_price_observed_at ? '<s>'+brl(previous)+'</s>' : null,
    desconto:rate>0 && rate<=100 ? Math.round(rate)+'%' : null,
    cupom:offer.coupon_code ? escapeHtml(clean(offer.coupon_code,80)) : null,
    link:escapeHtml(offer.affiliate_url)};
  const text=template.split('\n').filter(line=>![...line.matchAll(/\{([^}]+)\}/g)].some(m=>data[m[1]]==null))
    .map(line=>escapeHtml(line).replace(/\{([^}]+)\}/g,(_,k)=>data[k] ?? '')).join('\n').replace(/\n{3,}/g,'\n\n');
  const history=data.preco_anterior ? '\nPreço anterior monitorado em '+brasilia(parseTs(offer.previous_price_observed_at))+'; variações podem mudar.' : '';
  return text+history+'\n\n📅 Consultado em '+brasilia(parseTs(offer.fetched_at))+' (Brasília).\n#publicidade — preço e disponibilidade podem mudar.';
}
export function whatsappText(html) {
  return html.replace(/<b>/g,'*').replace(/<\/b>/g,'*').replace(/<s>/g,'~').replace(/<\/s>/g,'~').replace(/<code>/g,'').replace(/<\/code>/g,'')
    .replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
}

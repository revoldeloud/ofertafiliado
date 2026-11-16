import { parseTs } from './time.mjs';
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export const brl = (n) => 'R$ ' + n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d),)/g, '.');
/** Horário de Brasília (UTC-3 fixo; o Brasil não adota horário de verão desde 2019). */
export function brasilia(date) {
  const d = new Date(date.getTime() - 3 * 3_600_000), p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
/** Texto da publicação, somente com dados do registro verificado da fonte (preço com data da consulta). */
const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function renderMessage(offer) {
  const title = escapeHtml(clean(offer.title, 180));
  const price = Number(offer.price_amount);
  const original = Number(offer.original_price_amount ?? offer.original_price);
  const hasOriginal = Number.isFinite(original) && original > price && Number.isFinite(price) && original > 0;
  const coupon = clean(offer.coupon_code ?? offer.coupon, 80);
  const lines = ['🔥 <b>OFERTA IMPERDÍVEL!</b>', '', '🛍 <b>' + title + '</b>', ''];
  if (hasOriginal) lines.push('❌ <b>De:</b> <s>' + brl(original) + '</s>');
  lines.push('🔥 <b>Por:</b> <b>' + brl(price) + '</b>');
  if (coupon) lines.push('🎟 <b>Cupom:</b> <code>' + escapeHtml(coupon) + '</code>');
  lines.push('', '🔗 <b>Link do produto:</b>', escapeHtml(offer.affiliate_url), '', '#publicidade — preço e disponibilidade podem mudar.');
  return lines.join('\\n');
}

import { parseTs } from './time.mjs';
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export const brl = (n) => 'R$ ' + n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d),)/g, '.');
/** Horário de Brasília (UTC-3 fixo; o Brasil não adota horário de verão desde 2019). */
export function brasilia(date) {
  const d = new Date(date.getTime() - 3 * 3_600_000), p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
/** Texto da publicação, somente com dados do registro verificado da fonte (preço com data da consulta). */
export function renderMessage(offer) {
  const title = clean(offer.title, 180);
  const from = offer.price_max != null && offer.price_max > offer.price_amount ? 'a partir de ' : '';
  const lines = [`🛍 ${title}`, `💰 ${from}${brl(offer.price_amount)} (consultado em ${brasilia(parseTs(offer.fetched_at))}, horário de Brasília)`];
  if (offer.discount_rate > 0) lines.push(`🏷 desconto informado pela loja: ${Math.round(offer.discount_rate)}%`);
  lines.push(`🔗 ${offer.affiliate_url}`, '#publicidade — preço e disponibilidade podem mudar.');
  return lines.join('\n');
}

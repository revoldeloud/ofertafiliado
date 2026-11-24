/** Validação de URLs: HTTPS, sem credenciais, sem porta, host na allowlist (mitiga SSRF e links forjados). */
const ALLOW = {
  ml_product: ['mercadolivre.com.br','mercadolibre.com.br'],
  ml_link: ['mercadolivre.com.br','mercadolibre.com.br','meli.la'],
  ml_image: ['mlstatic.com'],\n  ae_product: ['aliexpress.com'],\n  ae_link: ['aliexpress.com'],\n  ae_image: ['alicdn.com', 'aliexpress-media.com'],\n
  shopee_link: ['shopee.com.br', 'shope.ee'],
  shopee_image: ['susercontent.com', 'shopee.com.br'],
};
export function isAllowedUrl(value, kind) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  let u;
  try { u = new URL(value); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
  const host = u.hostname.toLowerCase();
  return (ALLOW[kind] || []).some((s) => host === s || host.endsWith('.' + s));
}
export const linkKindFor = (marketplace) => (marketplace === 'shopee' ? 'shopee_link' : marketplace === 'mercado_livre' ? 'ml_link' : marketplace === 'aliexpress' ? 'ae_link' : null);


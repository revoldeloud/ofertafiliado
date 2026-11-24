const IMAGE_HOSTS = ['susercontent.com', 'shopee.com.br', 'mlstatic.com', 'alicdn.com', 'aliexpress-media.com'];

export function isAllowedWhatsAppImageUrl(value) {
  if (typeof value !== 'string' || !value) return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  return url.protocol === 'https:' && IMAGE_HOSTS.some(host => url.hostname === host || url.hostname.endsWith(`.${host}`));
}

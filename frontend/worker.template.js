const APP_HTML = __APP_HTML__;
const APP_JS = __APP_JS__;
const APP_CSS = __APP_CSS__;
const common = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
};
export default {
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: common });
    if (path === '/health') return Response.json({ service: 'ofertafiliado', status: 'ok', stage: 'preview' }, { headers: common });
    const assets = { '/': [APP_HTML, 'text/html'], '/app.js': [APP_JS, 'application/javascript'], '/app.css': [APP_CSS, 'text/css'] };
    const asset = assets[path];
    if (!asset) return new Response('Not found', { status: 404, headers: common });
    return new Response(request.method === 'HEAD' ? null : asset[0], { headers: { ...common, 'content-type': `${asset[1]}; charset=utf-8` } });
  },
};

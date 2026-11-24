const APP_HTML = __APP_HTML__;
const APP_JS = __APP_JS__;
const APP_CSS = __APP_CSS__;
const APP_ICON = __APP_ICON__;
const common = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https://*.susercontent.com https://*.shopee.com.br https://*.mlstatic.com; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};
const json = (body, status) => Response.json(body, { status, headers: common });
const ASSETS = { '/': [APP_HTML, 'text/html'], '/app.js': [APP_JS, 'application/javascript'], '/app.css': [APP_CSS, 'text/css'], '/favicon.svg': [APP_ICON, 'image/svg+xml'] };
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // API: mesma origem, repassada por service binding. A identidade (JWT do Cloudflare Access) é verificada pela API.
    if (url.pathname.startsWith('/achados/')) {
      if (!env.API) return json({code:'API_UNAVAILABLE'},503);
      return env.API.fetch(request);
    }
    if (url.pathname.startsWith('/v1/')) {
      if (!env.API) return json({ code: 'API_UNAVAILABLE' }, 503);
      if (!METHODS.includes(request.method)) return json({ code: 'METHOD_NOT_ALLOWED' }, 405);
      const res = await env.API.fetch(request);
      const headers = new Headers(res.headers);
      for (const [k, v] of Object.entries(common)) headers.set(k, v);
      headers.set('content-type', res.headers.get('content-type') || 'application/json; charset=utf-8');
      return new Response(res.body, { status: res.status, headers });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: common });
    if (url.pathname === '/favicon.ico') return new Response(null, { status: 308, headers: { ...common, location: '/favicon.svg' } });
    if (url.pathname === '/health') return json({ service: 'ofertafiliado', status: 'ok', stage: 'app' }, 200);
    const asset = ASSETS[url.pathname];
    if (!asset) return new Response('Not found', { status: 404, headers: common });
    return new Response(request.method === 'HEAD' ? null : asset[0], { headers: { ...common, 'content-type': `${asset[1]}; charset=utf-8` } });
  },
};


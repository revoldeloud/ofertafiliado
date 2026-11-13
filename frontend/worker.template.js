const APP_HTML = __APP_HTML__;
const APP_JS = __APP_JS__;
const APP_CSS = __APP_CSS__;
const common = {
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'cache-control': 'no-store',
  'content-security-policy': "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' https://accounts.google.com/gsi/style; img-src 'self' data:; connect-src 'self' https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/; frame-ancestors 'none'; base-uri 'none'",
  'cross-origin-opener-policy':'same-origin-allow-popups',
};
export default {
  async fetch(request,env) {
    const path = new URL(request.url).pathname;
    const enabled = env?.ENABLE_API === 'true' && !!env?.API && typeof env?.PUBLIC_GOOGLE_CLIENT_ID === 'string' && env.PUBLIC_GOOGLE_CLIENT_ID.length > 0;
    if(path==='/config' && request.method==='GET') return Response.json(enabled?{enabled:true,clientId:env.PUBLIC_GOOGLE_CLIENT_ID}:{enabled:false},{headers:common});
    if(path.startsWith('/v1/')) {
      if(!enabled) return Response.json({code:'NOT_CONFIGURED'},{status:503,headers:common});
      const upstream=await env.API.fetch(request);
      const h=new Headers(upstream.headers);for(const [key,value] of Object.entries(common))h.set(key,value);
      return new Response(upstream.body,{status:upstream.status,headers:h});
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: common });
    if (path === '/health') return Response.json({ service: 'ofertafiliado', status: 'ok', stage: enabled?'configured':'preview' }, { headers: common });
    const assets = { '/': [APP_HTML, 'text/html'], '/app.js': [APP_JS, 'application/javascript'], '/app.css': [APP_CSS, 'text/css'] };
    const asset = assets[path];
    if (!asset) return new Response('Not found', { status: 404, headers: common });
    return new Response(request.method === 'HEAD' ? null : asset[0], { headers: { ...common, 'content-type': `${asset[1]}; charset=utf-8` } });
  },
};

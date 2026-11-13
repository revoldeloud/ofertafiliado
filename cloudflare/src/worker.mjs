import {createGoogleVerifier,authenticateSession} from './identity.mjs';
import {createAuthHandler} from './auth-http.mjs';
import {createCampaignHandler} from './campaign-http.mjs';
import {createConnectionHandler} from './connection-http.mjs';
import {createDestinationHandler} from './destination-http.mjs';
import {createInvitationHandler} from './invitation-http.mjs';
import {createSearchRuleHandler} from './search-rule-http.mjs';
import {createPublicationHandler} from './publication-http.mjs';

// This entrypoint deliberately fails closed until the OAuth client ID, origin,
// DB binding and a reviewed identity-provisioning process are configured.
export default {
  async fetch(request,env) {
    const path=new URL(request.url).pathname;
    if(path==='/health' && request.method==='GET') return Response.json({service:'ofertafiliado-api',stage:'development'},{headers:{'cache-control':'no-store'}});
    if(!env?.GOOGLE_CLIENT_ID || !env?.APP_ORIGIN || !env?.DB) return Response.json({code:'NOT_CONFIGURED'},{status:503,headers:{'cache-control':'no-store'}});
    if(path.startsWith('/v1/auth/')) return createAuthHandler({verifyIdentity:createGoogleVerifier(env.GOOGLE_CLIENT_ID),allowedOrigin:env.APP_ORIGIN})(request,env);
    if(path.endsWith('/invitations')) return createInvitationHandler({authenticate:authenticateSession,allowedOrigin:env.APP_ORIGIN})(request,env);
    if(path.includes('/destinations')) return createDestinationHandler({authenticate:authenticateSession,allowedOrigin:env.APP_ORIGIN})(request,env);
    if(path.includes('/connections')) return createConnectionHandler({authenticate:authenticateSession,allowedOrigin:env.APP_ORIGIN})(request,env);
    if(path.includes('/search-rules')) return createSearchRuleHandler({authenticate:authenticateSession,allowedOrigin:env.APP_ORIGIN})(request,env);
    if(path.includes('/publications')) return createPublicationHandler({authenticate:authenticateSession,allowedOrigin:env.APP_ORIGIN})(request,env);
    if(path.startsWith('/v1/organizations/')) return createCampaignHandler({authenticate:authenticateSession,allowedOrigin:env.APP_ORIGIN})(request,env);
    return Response.json({code:'NOT_FOUND'},{status:404,headers:{'cache-control':'no-store'}});
  }
};

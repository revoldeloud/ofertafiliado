import { DomainError, listCampaigns, createCampaign, updateCampaign, pauseCampaign, resumeCampaign } from './campaigns.mjs';

const headers = {'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const response = (data,status=200) => new Response(JSON.stringify(data),{status,headers});
const segment = /^[A-Za-z0-9_-]{1,128}$/;
const maxBody = 8192;

export async function readJson(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) throw new DomainError('UNSUPPORTED_MEDIA_TYPE',415);
  const length=request.headers.get('content-length');
  if (length && (!/^\d+$/.test(length) || Number(length)>maxBody)) throw new DomainError('BODY_TOO_LARGE',413);
  if (!request.body) throw new DomainError('INVALID_BODY',400);
  const reader=request.body.getReader(); const chunks=[]; let size=0;
  try {
    while (true) {
      const {done,value}=await reader.read(); if(done) break;
      size+=value.byteLength; if(size>maxBody) { await reader.cancel(); throw new DomainError('BODY_TOO_LARGE',413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes=new Uint8Array(size);let offset=0; for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
  try { return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)); } catch { throw new DomainError('INVALID_BODY',400); }
}

/** Only bind authenticate to a verified identity provider; never trust request headers directly.
 * A separately protected deployment and an explicit origin are required. */
export function createCampaignHandler({authenticate,allowedOrigin}={}) {
  return async (request,env) => {
    try {
      if (typeof authenticate !== 'function' || !allowedOrigin || !env?.DB) return response({code:'NOT_CONFIGURED'},503);
      let origin; try { const u=new URL(allowedOrigin); if(u.protocol!=='https:' || u.origin!==allowedOrigin) throw Error(); origin=u.origin; } catch { return response({code:'NOT_CONFIGURED'},503); }
      const path=new URL(request.url).pathname.split('/');
      if(path.length<5 || path[1]!=='v1' || path[2]!=='organizations' || path[4]!=='campaigns' || !segment.test(path[3])) return response({code:'NOT_FOUND'},404);
      const org=path[3]; const isCollection=path.length===5;
      const isItem=path.length===6 && segment.test(path[5]);
      const isAction=path.length===7 && segment.test(path[5]) && ['pause','resume'].includes(path[6]);
      if(!isCollection&&!isItem&&!isAction) return response({code:'NOT_FOUND'},404);
      if(!((isCollection && ['GET','POST'].includes(request.method)) || (isItem && request.method==='PUT') || (isAction && request.method==='POST'))) return response({code:'METHOD_NOT_ALLOWED'},405);
      if(request.method!=='GET' && request.headers.get('origin')!==origin) return response({code:'INVALID_ORIGIN'},403);
      const identity=await authenticate(request,env);
      if(!identity || typeof identity.userId!=='string' || !identity.userId) return response({code:'UNAUTHORIZED'},401);
      if(isCollection && request.method==='GET') return response({items:await listCampaigns(env.DB,identity,org)});
      if(isCollection) return response({item:await createCampaign(env.DB,identity,org,await readJson(request))},201);
      if(isItem) return response({item:await updateCampaign(env.DB,identity,org,path[5],await readJson(request))});
      const action=path[6]==='pause'?pauseCampaign:resumeCampaign;
      return response({item:await action(env.DB,identity,org,path[5])});
    } catch(error) {
      if(error instanceof DomainError) return response({code:error.code},error.status);
      return response({code:'SERVER_ERROR'},500);
    }
  };
}

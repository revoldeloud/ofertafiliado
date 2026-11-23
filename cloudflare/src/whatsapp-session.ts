import { DurableObject } from 'cloudflare:workers';
import type { HostStoreCallbacks, HostWASocket } from '@oxidezap/baileyrs/host';
import { createWhatsAppStore } from './whatsapp-store.mjs';
import { fetchWhatsAppWebVersion } from './whatsapp-version.mjs';
import { normalizeWhatsAppGroups } from './whatsapp-groups.mjs';

type Env = Record<string, unknown>;
type State = { state: 'stopped' | 'connecting' | 'waiting_for_qr' | 'waiting_for_pairing_code' | 'connected' | 'logged_out' | 'closed'; qr?: string; pairing_code?: string; error?: string };
const MAX_RECONNECT_ATTEMPTS = 8;

let wasmInitialized = false;

/** Uma sessão isolada por organização, guardada em SQLite do Durable Object. */
export class WhatsAppSession extends DurableObject<Env> {
  private socket?: HostWASocket;
  private status: State = { state: 'stopped' };
  private startPromise?: Promise<void>;
  private retryAt = 0;
  private disconnecting = false;
  private pairingPhone?: string;
  private pairingCodeRequested = false;

  private async scheduleRetry() {
    const attempts=(await this.ctx.storage.get<number>('wa:retry-count')??0)+1;
    await this.ctx.storage.put('wa:retry-count',attempts);
    if(attempts>MAX_RECONNECT_ATTEMPTS){this.status={state:'closed',error:'WHATSAPP_RETRY_LIMIT'};return;}
    this.retryAt=Date.now()+Math.min(30_000*2**(attempts-1),15*60_000);
    await this.ctx.storage.put('wa:retry-at',this.retryAt);
    await this.ctx.storage.setAlarm(this.retryAt);
  }

  private store(): HostStoreCallbacks {
    return createWhatsAppStore(this.ctx.storage, this.env, this.ctx.id.toString()) as HostStoreCallbacks;
  }

  private async requestPairingCode(socket: HostWASocket) {
    if (!this.pairingPhone || this.pairingCodeRequested) return;
    this.pairingCodeRequested = true;
    this.status = { state: 'connecting' };
    try {
      const code = await socket.requestPairingCode(this.pairingPhone);
      this.status = { state: 'waiting_for_pairing_code', pairing_code: code };
    } catch (error) {
      this.status = { state: 'closed', error: 'WHATSAPP_PAIRING_CODE_FAILED' };
      console.error(JSON.stringify({ level: 'error', msg: 'whatsapp_pairing_code_failed', name: error instanceof Error ? error.name : typeof error }));
      await this.scheduleRetry();
    }
  }

  private async start(pair: boolean) {
    if (this.socket || this.startPromise) return this.startPromise;
    const pending = this.open(pair).catch(async error => {
      const code = typeof error?.code === 'string' ? error.code : 'WHATSAPP_SESSION_START_FAILED';
      this.status = { state: 'closed', error: code };
      if (code === 'WHATSAPP_VERSION_UNAVAILABLE') await this.ctx.storage.put('wa:last-error', code);
      else await this.scheduleRetry();
      const reason = typeof error?.reason === 'string' && /^(NETWORK_OR_TIMEOUT|HTTP_\d{3}|BODY_READ_FAILED|REVISION_MISSING)$/.test(error.reason) ? error.reason : undefined;
      console.error(JSON.stringify({ level: 'error', msg: 'whatsapp_session_start_failed', code, reason, name: error instanceof Error ? error.name : typeof error }));
    });
    this.startPromise = pending;
    try { await pending; } finally { if (this.startPromise === pending) this.startPromise = undefined; }
  }

  private async open(pair: boolean) {
    const [host,wasmAsset,wasmApi,qrcodeApi]=await Promise.all([import('@oxidezap/baileyrs/host'),import('./whatsapp_rust_bridge_bg.wasm'),import('@oxidezap/whatsapp-rust-bridge/host'),import('qrcode')]);
    if (!wasmInitialized) { wasmApi.initSync({ module: wasmAsset.default }); wasmInitialized = true; }
    const version = await fetchWhatsAppWebVersion();
    const auth = await host.createAuthenticationState(this.store());
    if (!pair && !auth.creds.registered) { this.status = { state: 'stopped' }; return; }
    const socket = host.default({ auth, logger: undefined, version });
    this.socket = socket;
    socket.ev.on('connection.update', async ({ connection, qr, lastDisconnect }) => {
      if (qr && this.pairingPhone) {
        await this.requestPairingCode(socket);
      }
      else if (qr) this.status = { state: 'waiting_for_qr', qr: await qrcodeApi.default.toDataURL(qr) };
      else if (connection === 'open') { this.status = { state: 'connected' }; this.retryAt = 0; await this.ctx.storage.delete(['wa:retry-count','wa:retry-at','wa:last-error']); }
      else if (connection === 'connecting') this.status = { state: 'connecting' };
      else if (connection === 'close') {
        const disconnectError = lastDisconnect?.error as (Error & { output?: { statusCode?: number }; statusCode?: number }) | undefined;
        const code = disconnectError?.output?.statusCode ?? disconnectError?.statusCode;
        const outdated = code === 405 || /outdated/i.test(disconnectError?.message ?? '');
        this.socket = undefined;
        if(this.disconnecting){this.disconnecting=false;this.status={state:'stopped'};}
        else if (code === 401) { this.status = { state: 'logged_out' }; await this.ctx.storage.deleteAll(); }
        else if (outdated) { this.status = { state: 'closed', error: 'WHATSAPP_CLIENT_OUTDATED' }; await this.ctx.storage.put('wa:last-error','WHATSAPP_CLIENT_OUTDATED'); }
        else { this.status = { state: 'closed' }; await this.scheduleRetry(); }
      }
    });
    this.status = { state: 'connecting' };
    await this.ctx.storage.setAlarm(Date.now() + 60_000);
  }

  async alarm() {
    const attempts=await this.ctx.storage.get<number>('wa:retry-count')??0;
    const terminalError=await this.ctx.storage.get<string>('wa:last-error');
    if(terminalError==='WHATSAPP_CLIENT_OUTDATED'||terminalError==='WHATSAPP_VERSION_UNAVAILABLE')return;
    this.retryAt=await this.ctx.storage.get<number>('wa:retry-at')??this.retryAt;
    if (!this.socket && this.status.state !== 'logged_out' && attempts<=MAX_RECONNECT_ATTEMPTS && Date.now() >= this.retryAt) {
      try { await this.start(false); } catch { /* bounded retry via next alarm */ }
    }
    if(attempts<=MAX_RECONNECT_ATTEMPTS)await this.ctx.storage.setAlarm(Date.now() + 60_000);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/start' && request.method === 'POST') { this.disconnecting=false; this.pairingPhone=undefined;this.pairingCodeRequested=false; await this.ctx.storage.delete(['wa:retry-count','wa:retry-at','wa:last-error']); this.retryAt=0; await this.start(true); return Response.json(this.status); }
    if (url.pathname === '/pair' && request.method === 'POST') {
      let body: { phone_number?: unknown };
      try { const parsed: unknown = await request.json(); if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return Response.json({ error: 'INVALID_PHONE_NUMBER' }, { status: 400 }); body = parsed as { phone_number?: unknown }; } catch { return Response.json({ error: 'INVALID_PHONE_NUMBER' }, { status: 400 }); }
      const phone = typeof body.phone_number === 'string' ? body.phone_number.replace(/\D/g, '') : '';
      if (!/^[1-9]\d{7,14}$/.test(phone)) return Response.json({ error: 'INVALID_PHONE_NUMBER' }, { status: 400 });
      if (this.status.state === 'connected') return Response.json({ error: 'WHATSAPP_ALREADY_CONNECTED' }, { status: 409 });
      this.pairingPhone = phone;
      this.pairingCodeRequested = false;
      this.disconnecting = false;
      await this.ctx.storage.delete(['wa:retry-count','wa:retry-at','wa:last-error']);
      this.retryAt=0;
      if (this.socket && this.status.state !== 'connected') {
        await this.requestPairingCode(this.socket);
        return Response.json(this.status);
      }
      await this.start(true);
      return Response.json(this.status);
    }
    if (url.pathname === '/status' && request.method === 'GET') {
      const attempts=await this.ctx.storage.get<number>('wa:retry-count')??0;
      const terminalError=await this.ctx.storage.get<string>('wa:last-error');
      this.retryAt=await this.ctx.storage.get<number>('wa:retry-at')??this.retryAt;
      if(terminalError)this.status={state:'closed',error:terminalError};
      else if(attempts>MAX_RECONNECT_ATTEMPTS)this.status={state:'closed',error:'WHATSAPP_RETRY_LIMIT'};
      else if (!this.socket && this.status.state !== 'logged_out' && Date.now() >= this.retryAt) { try { await this.start(false); } catch { /* status below explains closed */ } }
      return Response.json(this.status);
    }
    if (url.pathname === '/groups' && request.method === 'GET') {
      if (!this.socket || this.status.state !== 'connected') return Response.json({ error: 'WHATSAPP_DISCONNECTED' }, { status: 424 });
      const listOverviews = (this.socket as HostWASocket & { groupFetchParticipatingOverviews?: () => Promise<Record<string, { id?: string; subject?: string }>> }).groupFetchParticipatingOverviews;
      if (typeof listOverviews !== 'function') return Response.json({ error: 'WHATSAPP_GROUP_LIST_UNAVAILABLE' }, { status: 502 });
      try {
        return Response.json(normalizeWhatsAppGroups(await listOverviews.call(this.socket)));
      } catch (error) {
        const details = error as { kind?: unknown; serverCode?: unknown; errorType?: unknown };
        const safe = (value: unknown) => typeof value === 'string' && /^[\w.-]{1,64}$/.test(value) ? value : undefined;
        const serverCode = typeof details?.serverCode === 'number' && Number.isInteger(details.serverCode) ? details.serverCode : undefined;
        console.error(JSON.stringify({ level: 'error', msg: 'whatsapp_group_list_failed', name: error instanceof Error ? error.name : typeof error, kind: safe(details?.kind), serverCode, errorType: safe(details?.errorType) }));
        return Response.json({ error: 'WHATSAPP_GROUP_LIST_FAILED' }, { status: 502 });
      }
    }
    if (url.pathname === '/send' && request.method === 'POST') {
      if (!this.socket || this.status.state !== 'connected') return Response.json({ error: 'WHATSAPP_DISCONNECTED' }, { status: 424 });
      const body = await request.json() as { jid?: string; text?: string; image_url?: string | null };
      if (!body.jid || !/^\d{5,30}(?:-\d{5,20})?@g\.us$/.test(body.jid) || typeof body.text !== 'string' || !body.text.trim() || body.text.length > 4000) return Response.json({ error: 'INVALID_MESSAGE' }, { status: 400 });
      let content: Record<string,unknown>={text:body.text};
      if(body.image_url){
        let imageUrl:URL;try{imageUrl=new URL(body.image_url)}catch{return Response.json({error:'INVALID_IMAGE_URL'},{status:400})}
        if(imageUrl.protocol!=='https:'||!['susercontent.com','mlstatic.com'].some(host=>imageUrl.hostname===host||imageUrl.hostname.endsWith(`.${host}`)))return Response.json({error:'INVALID_IMAGE_URL'},{status:400});
        const image=await fetch(imageUrl,{redirect:'manual',headers:{accept:'image/*'}});
        if(!image.ok||!image.headers.get('content-type')?.startsWith('image/'))return Response.json({error:'IMAGE_UNAVAILABLE'},{status:422});
        const declaredSize=Number(image.headers.get('content-length')||0);
        if(declaredSize>5_000_000)return Response.json({error:'IMAGE_TOO_LARGE'},{status:413});
        const bytes=new Uint8Array(await image.arrayBuffer());
        if(bytes.byteLength>5_000_000)return Response.json({error:'IMAGE_TOO_LARGE'},{status:413});
        content={image:bytes,caption:body.text};
      }
      const result = await this.socket.sendMessage(body.jid, content);
      const id = result?.key?.id;
      if (typeof id !== 'string') return Response.json({ error: 'UNKNOWN_DELIVERY' }, { status: 502 });
      return Response.json({ message_id: id });
    }
    if (url.pathname === '/disconnect' && request.method === 'POST') {
      this.disconnecting=true;
      this.pairingPhone=undefined;
      this.pairingCodeRequested=false;
      this.socket?.end(new Error('Session disconnected by owner'));
      this.socket = undefined;
      await this.ctx.storage.deleteAll();
      this.status = { state: 'stopped' };
      return Response.json({ state: 'stopped' });
    }
    return new Response('Not found', { status: 404 });
  }
}

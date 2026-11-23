const WA_WEB_URL = 'https://web.whatsapp.com/sw.js';
const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** Read the live WhatsApp Web client revision. A stale bundled revision can be rejected with 405. */
export async function fetchWhatsAppWebVersion(fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(WA_WEB_URL, {
      headers: { 'sec-fetch-site': 'none', 'user-agent': USER_AGENT },
      // WhatsApp Web may redirect this resource; match fetchLatestWaWebVersion
      // from Baileys and follow the redirect instead of treating it as a failure.
      redirect: 'follow',
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw Object.assign(new Error('WhatsApp Web version unavailable'), { code: 'WHATSAPP_VERSION_UNAVAILABLE', reason: 'NETWORK_OR_TIMEOUT' });
  }
  if (!response.ok) throw Object.assign(new Error('WhatsApp Web version unavailable'), { code: 'WHATSAPP_VERSION_UNAVAILABLE', reason: `HTTP_${response.status}` });
  let script;
  try { script = await response.text(); }
  catch { throw Object.assign(new Error('WhatsApp Web version unavailable'), { code: 'WHATSAPP_VERSION_UNAVAILABLE', reason: 'BODY_READ_FAILED' }); }
  const match = script.match(/\\?"client_revision\\?":\s*(\d+)/);
  const revision = Number(match?.[1]);
  if (!Number.isSafeInteger(revision) || revision <= 0) {
    throw Object.assign(new Error('WhatsApp Web version unavailable'), { code: 'WHATSAPP_VERSION_UNAVAILABLE', reason: 'REVISION_MISSING' });
  }
  return [2, 3000, revision];
}

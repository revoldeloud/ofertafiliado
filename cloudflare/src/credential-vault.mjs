/** Encryption-only building block. Never expose this module or key material to clients.
 * Keys are supplied by a secret manager; this module does not store keys. */
const encoder=new TextEncoder(), decoder=new TextDecoder('utf-8',{fatal:true});
const safeId=/^[A-Za-z0-9_-]{1,128}$/;
function fail(){throw new Error('VAULT_ERROR')}
function encode(bytes){let s='';for(const b of bytes)s+=String.fromCharCode(b);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function decode(value,max){
 if(typeof value!=='string'||!value||value.length>max||!/^[A-Za-z0-9_-]+$/.test(value))fail();
 try{const s=atob(value.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-value.length%4)%4));const bytes=Uint8Array.from(s,c=>c.charCodeAt(0));if(encode(bytes)!==value)fail();return bytes}catch{fail()}
}
function aad(context,keyId){if(!context||![context.organizationId,context.connectionId,context.provider,keyId].every(value=>typeof value==='string'&&safeId.test(value)))fail();return encoder.encode(JSON.stringify(['ofertafiliado-credential',1,context.organizationId,context.connectionId,context.provider,keyId]))}
async function key(raw,usage){const bytes=decode(raw,43);if(bytes.length!==32)fail();try{return await crypto.subtle.importKey('raw',bytes,{name:'AES-GCM'},false,[usage])}finally{bytes.fill(0)}}
export async function encryptCredential(plaintext,context,{keyId,secret}){
 if(typeof plaintext!=='string')fail();const data=encoder.encode(plaintext);if(data.length===0||data.length>8192)fail();
 const additionalData=aad(context,keyId), iv=crypto.getRandomValues(new Uint8Array(12));
 try{const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData,tagLength:128},await key(secret,'encrypt'),data);return {version:1,keyId,iv:encode(iv),ciphertext:encode(new Uint8Array(encrypted))}}catch{fail()}finally{data.fill(0)}
}
export async function decryptCredential(record,context,resolveKey){
 if(!record||record.version!==1||typeof resolveKey!=='function')fail();
 const additionalData=aad(context,record.keyId),iv=decode(record.iv,16),ciphertext=decode(record.ciphertext,10950);if(iv.length!==12||ciphertext.length<17||ciphertext.length>8208)fail();
 try{const secret=await resolveKey(record.keyId);const plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData,tagLength:128},await key(secret,'decrypt'),ciphertext);const bytes=new Uint8Array(plaintext);try{return decoder.decode(bytes)}finally{bytes.fill(0)}}catch{fail()}
}
export async function rotateCredential(record,context,resolveKey,next){
 const plaintext=await decryptCredential(record,context,resolveKey);return encryptCredential(plaintext,context,next);
}

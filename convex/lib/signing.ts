export type Envelope = { timestamp:number; payload:string; signature:string };
const encoder = new TextEncoder();
async function key(secret:string) {
  if(secret.length<32) throw new Error("Signing secret must contain at least 32 characters");
  return crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
}
const bytes=(hex:string)=>Uint8Array.from(hex.match(/.{2}/g)!,h=>parseInt(h,16));
export async function sign(secret:string,body:unknown,timestamp=Date.now()):Promise<Envelope> {
  const payload=JSON.stringify(body);
  const signature=Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",await key(secret),encoder.encode(timestamp+"."+payload))),b=>b.toString(16).padStart(2,"0")).join("");
  return {timestamp,payload,signature};
}
export async function verify(secret:string,e:unknown,now=Date.now()):Promise<unknown> {
  if(!e||typeof e!=="object") throw new Error("Invalid envelope");
  const {timestamp,payload,signature}=e as Envelope;
  if(!Number.isSafeInteger(timestamp)||Math.abs(now-timestamp)>300000||typeof payload!=="string"||payload.length>100000||typeof signature!=="string"||! /^[a-f0-9]{64}$/.test(signature)) throw new Error("Invalid envelope");
  if(!await crypto.subtle.verify("HMAC",await key(secret),bytes(signature),encoder.encode(timestamp+"."+payload))) throw new Error("Invalid signature");
  return JSON.parse(payload);
}

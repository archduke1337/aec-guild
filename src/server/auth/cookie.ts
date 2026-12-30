import { z } from "zod";
export function authCookie(origin: string, kind:"staff"|"mfa"|"challenge"|"recovery"|"portal"="staff") {
  const secure = new URL(origin).protocol === "https:";
  return { name:secure ? "__Host-aec_"+kind : "aec_"+kind+"_dev", options:{ httpOnly:true, secure, sameSite:"strict" as const, path:"/" } };
}

export const staffCookie=(origin:string)=>authCookie(origin,"staff");

export function sessionExpiry(expire: string, now=Date.now()) {
  const timestamp = Date.parse(expire);
  // Eight-hour absolute browser session maximum, never extend provider expiration.
  if (!Number.isFinite(timestamp) || timestamp <= now) return null;
  return new Date(Math.min(timestamp, now + 8*60*60*1000));
}
/** Server-enforced absolute session age even if a cookie is replayed. */
export function providerSessionExpiry(session:{expire:string;$createdAt:string},now=Date.now()){
  const created=Date.parse(session.$createdAt),expires=Date.parse(session.expire);
  if(!Number.isFinite(created)||!Number.isFinite(expires)||created>now||expires<=now)return null;
  const deadline=Math.min(expires,created+8*60*60*1000);
  return deadline>now?new Date(deadline):null;
}
export const loginInput = z.strictObject({ email:z.email().trim().max(254), password:z.string().min(8).max(256) });
export function sameOrigin(originHeader: string|null, configuredOrigin: string) {
  return originHeader !== null && originHeader === new URL(configuredOrigin).origin;
}

/** Parse only the exact cookie name; duplicate cookies are ambiguous. */
export function sessionCookieValue(headers:Headers,name:string){
  const values=(headers.get("cookie")??"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(name+"="));
  if(values.length!==1)return undefined;
  try{return decodeURIComponent(values[0].slice(name.length+1))||undefined;}catch{return undefined;}
}

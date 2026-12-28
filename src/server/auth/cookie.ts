import { z } from "zod";
export function authCookie(origin: string, kind:"staff"|"mfa"|"challenge"|"recovery"="staff") {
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
export const loginInput = z.strictObject({ email:z.email().trim().max(254), password:z.string().min(8).max(256) });
export function sameOrigin(originHeader: string|null, configuredOrigin: string) {
  return originHeader !== null && originHeader === new URL(configuredOrigin).origin;
}

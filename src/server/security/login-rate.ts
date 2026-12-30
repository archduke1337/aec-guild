import { createHmac } from "node:crypto";

const WINDOW_MS = 10 * 60 * 1000;
const limits={
  login:[60,8],mfa:[40,8],recovery:[40,3],reset:[40,8],intake:[120,5],
  portal_login:[120,8],portal_save:[300,30],portal_intake:[120,8],portal_privacy:[120,12],org_access:[40,12],commercial:[80,20],inquiry:[80,20],staff_invite:[40,8],
} as const;
export type RatePurpose=keyof typeof limits;
export function rateWindow(secret: string, scope: "global" | "account", email: string, now=Date.now(), purpose:RatePurpose="login") {
  const end=(Math.floor(now/WINDOW_MS)+1)*WINDOW_MS;
  const key=scope === "global" ? "global" : "account:"+email.trim().toLowerCase();
  const rowId=createHmac("sha256",secret).update(purpose+":"+key+":"+end).digest("hex").slice(0,36);
  return {rowId,windowEnd:new Date(end).toISOString(),limit:limits[purpose][scope==="global"?0:1]};
}

export type Counter = {create:(id:string,end:string)=>Promise<number>; increment:(id:string)=>Promise<number>};
/** Atomic provider increment; only an exact conflict may trigger increment. */
export async function consume(counter:Counter, bucket:ReturnType<typeof rateWindow>) {
  let hits:number;
  try { hits=await counter.create(bucket.rowId,bucket.windowEnd); }
  catch (error) {
    if (!error || typeof error!=="object" || !("code" in error) || error.code!==409) throw error;
    hits=await counter.increment(bucket.rowId);
  }
  if (!Number.isSafeInteger(hits) || hits<1) throw new Error("Invalid counter response");
  return hits<=bucket.limit;
}

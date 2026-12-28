import { createHmac } from "node:crypto";

const WINDOW_MS = 10 * 60 * 1000;
export function rateWindow(secret: string, scope: "global" | "account", email: string, now=Date.now(), purpose:"login"|"mfa"|"recovery"|"reset"|"intake"="login") {
  const end=(Math.floor(now/WINDOW_MS)+1)*WINDOW_MS;
  const key=scope === "global" ? "global" : "account:"+email.trim().toLowerCase();
  const rowId=createHmac("sha256",secret).update(purpose+":"+key+":"+end).digest("hex").slice(0,36);
  return {rowId,windowEnd:new Date(end).toISOString(),limit:scope==="global"?(purpose==="intake"?120:purpose==="login"?60:40):(purpose==="recovery"?3:purpose==="intake"?5:8)};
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

import { createHash } from "node:crypto";
export const stableId=value=>createHash("sha256").update(value).digest("hex").slice(0,36);
export const dueStates=["pending","retry_wait","provider_queued","leased"];
export const maxAttempts=8;
export const isDue=(row,now)=>dueStates.includes(row.status)&&Number.isFinite(Date.parse(row.nextAttemptAt))&&Date.parse(row.nextAttemptAt)<=now&&(row.status!=="leased"||Number.isFinite(Date.parse(row.leaseUntil))&&Date.parse(row.leaseUntil)<=now);
export function providerOutcome(message){
  // Provider-reported status, not a claim of inbox delivery or reading.
  if(message.status==="sent"){
    return (!Array.isArray(message.deliveryErrors)||message.deliveryErrors.length||!Number.isSafeInteger(message.deliveredTotal)||message.deliveredTotal<=0)?"partial_failure":"sent";
  }
  if(message.status==="failed")return "permanently_failed";
  if(["processing","scheduled","pending"].includes(message.status))return "provider_queued";
  return "reconcile_required";
}
export const retryDelay=attempt=>Math.min(60*60*1000,30*1000*2**Math.min(6,attempt));

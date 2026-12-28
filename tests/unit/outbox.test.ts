import { describe,expect,it } from "vitest";
import { isDue,providerOutcome,retryDelay,stableId } from "../../scripts/outbox-policy.mjs";
describe("outbox delivery policy",()=>{
  const current=Date.parse("2026-12-28T00:00:00Z");
  it("never sends blocked intents and excludes unexpired leases",()=>{
    expect(isDue({status:"blocked_provider",nextAttemptAt:new Date(current).toISOString()},current)).toBe(false);
    expect(isDue({status:"leased",nextAttemptAt:new Date(current).toISOString(),leaseUntil:new Date(current+1000).toISOString()},current)).toBe(false);
    expect(isDue({status:"leased",nextAttemptAt:new Date(current).toISOString(),leaseUntil:new Date(current-1000).toISOString()},current)).toBe(true);
  });
  it("reconciles provider status rather than guessing delivery",()=>{
    expect(providerOutcome({status:"sent",deliveredTotal:1,deliveryErrors:[]})).toBe("sent");
    expect(providerOutcome({status:"sent",deliveredTotal:0,deliveryErrors:[]})).toBe("partial_failure");
    expect(providerOutcome({status:"sent",deliveredTotal:1,deliveryErrors:["failure"]})).toBe("partial_failure");
    expect(providerOutcome({status:"sent"})).toBe("partial_failure");
    expect(providerOutcome({status:"processing"})).toBe("provider_queued");
    expect(providerOutcome({status:"failed"})).toBe("permanently_failed");
    expect(providerOutcome({status:"unexpected"})).toBe("reconcile_required");
  });
  it("uses stable provider IDs and bounded backoff",()=>{
    expect(stableId("aec-mail:row")).toEqual(stableId("aec-mail:row"));
    expect(stableId("aec-mail:row")).toHaveLength(36);
    expect(retryDelay(4)).toBeGreaterThan(retryDelay(1));
    expect(retryDelay(999)).toBeLessThanOrEqual(3600000);
  });
});

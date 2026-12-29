import { describe,it,expect } from "vitest";
import { currentGrant,type ConsentScope } from "@/domains/governance/consent";
import { canReviewCandidate } from "@/server/authorization/professional-scope";
import { authorize } from "@/server/authorization/policy";
import { providerOutcome,isDue,retryDelay } from "../../scripts/outbox-policy.mjs";
const scope:ConsentScope={teamId:"team",subjectType:"professional",subjectId:"candidate",purpose:"recruitment_processing"};
const grant={$id:"grant",...scope,policyVersion:"v1",status:"granted",grantedAt:"2026-12-28T00:00:00Z",eventOf:null};
describe("append-only consent ledger",()=>{
  it("denies absent, expired/invalid/mismatched/withdrawn or ambiguous consent",()=>{
    expect(currentGrant([grant],scope)?.$id).toBe("grant");
    expect(currentGrant([],scope)).toBeNull();
    expect(currentGrant([{...grant,teamId:"other"}],scope)).toBeNull();
    expect(currentGrant([{...grant,purpose:"marketing"}],scope)).toBeNull();
    expect(currentGrant([{...grant,grantedAt:"invalid"}],scope)).toBeNull();
    expect(currentGrant([grant,{...grant,$id:"other-grant"}],scope)).toBeNull();
    const withdrawal={...grant,$id:"withdrawal",status:"withdrawn",eventOf:"grant",grantedAt:null,withdrawnAt:"2026-12-28T01:00:00Z"};
    expect(currentGrant([grant,withdrawal],scope)).toBeNull();
    expect(currentGrant([grant],{...scope,purpose:"marketing"})).toBeNull();
  });
  it("manager-only consent administration and assigned recruiter candidates; no owner bypass",()=>{
    const actor={userId:"staff",teamId:"team",displayName:"Synthetic",roles:["recruiter"] as const,active:true};
    expect(canReviewCandidate(actor,{teamId:"team",ownerId:"staff"})).toBe(true);
    expect(canReviewCandidate(actor,{teamId:"team",ownerId:"other"})).toBe(false);
    expect(canReviewCandidate(actor,{teamId:"other",ownerId:"staff"})).toBe(false);
    expect(authorize(actor,"consent.manage",{confirmedTeamAccess:true})).toBe(false);
    expect(authorize({...actor,roles:["manager"]},"consent.manage",{confirmedTeamAccess:true})).toBe(true);
    expect(authorize({...actor,roles:["owner"]},"consent.manage",{confirmedTeamAccess:true})).toBe(false);
  });
});
describe("outbox delivery policy",()=>{
  it("delivers only due/expired leases and never equates queue with sent",()=>{
    const now=Date.now(),old=new Date(now-1000).toISOString(),future=new Date(now+1000).toISOString();
    expect(isDue({status:"pending",nextAttemptAt:old},now)).toBe(true);
    expect(isDue({status:"leased",nextAttemptAt:old,leaseUntil:future},now)).toBe(false);
    expect(isDue({status:"leased",nextAttemptAt:old,leaseUntil:old},now)).toBe(true);
    expect(isDue({status:"blocked_provider",nextAttemptAt:old},now)).toBe(false);
    expect(providerOutcome({status:"processing"})).toBe("provider_queued");
    expect(providerOutcome({status:"sent",deliveredTotal:1,deliveryErrors:[]})).toBe("sent");
    expect(providerOutcome({status:"sent",deliveredTotal:0})).toBe("partial_failure");
    expect(providerOutcome({status:"failed"})).toBe("permanently_failed");
    expect(providerOutcome({status:"draft"})).toBe("reconcile_required");
    expect(retryDelay(20)).toBeLessThanOrEqual(3600000);
  });
});

it("does not accept a future or purpose-mismatched scoped processing grant",()=>{
  expect(currentGrant([{...grant,grantedAt:new Date(Date.now()+86400000).toISOString()}],scope)).toBeNull();
  expect(currentGrant([{...grant,scopeRef:"different-purpose"}],scope)).toBeNull();
});

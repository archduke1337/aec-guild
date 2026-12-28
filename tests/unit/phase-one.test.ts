import { describe,expect,it,vi } from "vitest";
import { establishIdentity,type StaffIdentity } from "@/domains/identity/staff";
import { authorize } from "@/server/authorization/policy";
import { canReadLead,leadListScope } from "@/server/authorization/lead-scope";
import { staffCookie,sameOrigin,sessionExpiry,loginInput } from "@/server/auth/cookie";
import { consume,rateWindow } from "@/server/security/login-rate";
import { readSmallForm } from "@/server/security/form";
import { getAuthConfig } from "@/config/appwrite-env";
import manifest from "../../appwrite/schema/001-phase-one.json";

const user={$id:"staff-a",status:true,emailVerification:true};
const membership={teamId:"guild",userId:"staff-a",confirm:true,roles:["recruiter","unexpected-admin"]};
const profile={$id:"staff-a",authUserId:"staff-a",teamId:"guild",displayName:"Synthetic Staff",active:true,timezone:"Asia/Kolkata"};
const identity=()=>establishIdentity(user,[membership],profile,"guild")!;
describe("trusted identity",()=>{
  it("intersects verified auth account, confirmed team membership and active matching profile",()=>{
    expect(identity()).toMatchObject({userId:"staff-a",roles:["recruiter"],teamId:"guild"});
    expect(establishIdentity({...user,emailVerification:false},[membership],profile,"guild")).toBeNull();
    expect(establishIdentity({...user,status:false},[membership],profile,"guild")).toBeNull();
    expect(establishIdentity(user,[],profile,"guild")).toBeNull();
    expect(establishIdentity(user,[{...membership,confirm:false}],profile,"guild")).toBeNull();
    expect(establishIdentity(user,[{...membership,teamId:"other"}],profile,"guild")).toBeNull();
    expect(establishIdentity(user,[{...membership,userId:"other"}],profile,"guild")).toBeNull();
    expect(establishIdentity(user,[membership],{...profile,active:false},"guild")).toBeNull();
    expect(establishIdentity(user,[membership],{...profile,teamId:"wrong"},"guild")).toBeNull();
    expect(establishIdentity(user,[membership],{...profile,authUserId:"wrong"},"guild")).toBeNull();
    expect(establishIdentity(user,[membership,membership],profile,"guild")).toBeNull();
  });
  it("unknown roles and client profile role claims never grant access",()=>{
    expect(establishIdentity(user,[{...membership,roles:["admin"]}],{...profile,roles:["owner"]},"guild")).toBeNull();
    expect(authorize(identity(),"staff.manage")).toBe(false);
    expect(authorize(identity(),"workspace.enter")).toBe(true);
  });
});
describe("scope policies",()=>{
  it("restricts recruiter list and direct-ID read to assigned team rows",()=>{
    expect(leadListScope(identity())).toEqual({teamId:"guild",ownerId:"staff-a"});
    expect(canReadLead(identity(),{teamId:"guild",ownerId:"staff-a"})).toBe(true);
    expect(canReadLead(identity(),{teamId:"guild",ownerId:"staff-b"})).toBe(false);
    expect(canReadLead(identity(),{teamId:"other",ownerId:"staff-a"})).toBe(false);
    expect(canReadLead(identity(),{teamId:"guild",ownerId:null})).toBe(false);
  });
  it("limits manager to confirmed team and does not grant owner implicit recruitment privileges",()=>{
    const manager:StaffIdentity={...identity(),roles:["manager"]};
    expect(leadListScope(manager)).toEqual({teamId:"guild"});
    expect(canReadLead(manager,{teamId:"guild",ownerId:"staff-b"})).toBe(true);
    expect(canReadLead(manager,{teamId:"other",ownerId:"staff-a"})).toBe(false);
    for(const role of ["owner","verifier","publisher","finance"] as const){
      expect(leadListScope({...identity(),roles:[role]})).toBeNull();
      expect(canReadLead({...identity(),roles:[role]},{teamId:"guild",ownerId:"staff-a"})).toBe(false);
    }
    expect(leadListScope({...identity(),active:false})).toBeNull();
  });
});
describe("secure SSR primitives",()=>{
  it("uses a host-only secure HttpOnly Strict cookie, except local development",()=>{
    expect(staffCookie("https://guild.example.invalid")).toEqual({name:"__Host-aec_staff",options:{httpOnly:true,secure:true,sameSite:"strict",path:"/"}});
    expect(staffCookie("http://localhost:3000").options.secure).toBe(false);
    expect(sameOrigin("https://guild.example.invalid","https://guild.example.invalid")).toBe(true);
    expect(sameOrigin("https://attacker.example.invalid","https://guild.example.invalid")).toBe(false);
    expect(sameOrigin(null,"https://guild.example.invalid")).toBe(false);
  });
  it("caps session lifetime and validates exact fields",()=>{
    const now=Date.parse("2026-12-28T00:00:00Z");
    expect(sessionExpiry("2026-12-29T00:00:00Z",now)?.toISOString()).toBe("2026-12-28T08:00:00.000Z");
    expect(sessionExpiry("2026-12-27T00:00:00Z",now)).toBeNull();
    expect(loginInput.safeParse({email:"staff@example.invalid",password:"12345678",roles:["owner"]}).success).toBe(false);
  });
  it("requires explicitly enabled, separate keys, safe origin and complete environment",()=>{
    const env={APPWRITE_AUTH_ENABLED:"true",APPWRITE_ENDPOINT:"https://cloud.example.invalid/v1",APPWRITE_PROJECT_ID:"test",APPWRITE_DATABASE_ID:"test",APPWRITE_STAFF_TEAM_ID:"guild",APPWRITE_RUNTIME_API_KEY:"runtime-key",APPWRITE_AUTH_API_KEY:"session-key",APPWRITE_LOGIN_RATE_SECRET:"x".repeat(32),APP_BASE_URL:"https://guild.example.invalid"};
    expect(getAuthConfig(env)).not.toBeNull();
    expect(getAuthConfig({...env,APPWRITE_AUTH_ENABLED:"false"})).toBeNull();
    expect(getAuthConfig({...env,APPWRITE_AUTH_API_KEY:env.APPWRITE_RUNTIME_API_KEY})).toBeNull();
    expect(getAuthConfig({...env,APP_BASE_URL:"http://guild.example.invalid"})).toBeNull();
    expect(getAuthConfig({...env,APP_BASE_URL:"http://localhost:3000",VERCEL:"1"})).toBeNull();
  });
});
describe("durable login limits",()=>{
  it("hashes normalized identity, separates global/account/windows without storing email",()=>{
    const s="secret".repeat(8),now=1000;
    const a=rateWindow(s,"account","ALICE@example.invalid",now);
    expect(a).toEqual(rateWindow(s,"account","alice@example.invalid",now));
    expect(a.rowId).not.toContain("alice");
    expect(a.rowId).toHaveLength(36);
    expect(a.rowId).not.toBe(rateWindow(s,"global","alice@example.invalid",now).rowId);
    expect(a.rowId).not.toBe(rateWindow(s,"account","alice@example.invalid",now+600000).rowId);
  });
  it("increments only on unique row conflict, rejects over quota, fails closed on outage",async()=>{
    const b=rateWindow("s","account","a@example.invalid");
    const counter={create:vi.fn().mockRejectedValue({code:409}),increment:vi.fn().mockResolvedValue(9)};
    expect(await consume(counter,b)).toBe(false);
    expect(counter.increment).toHaveBeenCalledWith(b.rowId);
    counter.create.mockRejectedValue({code:503});
    await expect(consume(counter,b)).rejects.toEqual({code:503});
    counter.create.mockResolvedValue(1);
    expect(await consume(counter,b)).toBe(true);
    counter.create.mockResolvedValue(NaN);
    await expect(consume(counter,b)).rejects.toThrow("Invalid counter");
  });
});
describe("bounded request and schema",()=>{
  it("rejects wrong content type, actual oversize, and parses valid form",async()=>{
    const request=(body:string,type="application/x-www-form-urlencoded")=>new Request("https://guild.example.invalid/api",{method:"POST",headers:{"content-type":type},body});
    expect((await readSmallForm(request("email=s%40example.invalid&password=test")) )?.get("email")).toBe("s@example.invalid");
    expect(await readSmallForm(request("a".repeat(4097)))).toBeNull();
    expect(await readSmallForm(request("{}", "application/json"))).toBeNull();
  });
  it("ships unique table IDs, bounded columns and indexes only referencing known fields",()=>{
    expect(manifest.tables).toHaveLength(15);
    expect(new Set(manifest.tables.map(t=>t.id)).size).toBe(manifest.tables.length);
    for(const table of manifest.tables){
      const keys=table.columns.map(c=>c.key);
      expect(new Set(keys).size).toBe(keys.length);
      for(const index of table.indexes)expect(index.columns.every(key=>keys.includes(key))).toBe(true);
    }
  });
});

import { sealRecoveryToken,openRecoveryToken } from "@/server/auth/recovery-token";
describe("opaque recovery tokens",()=>{
  it("has fixed length and rejects tampering, wrong key and expired token",()=>{
    const secret="s".repeat(32), now=Date.now();
    const a=sealRecoveryToken("provider-id",secret,now);
    const b=sealRecoveryToken("a".repeat(36),secret,now);
    expect(a.length).toBe(b.length);
    expect(a).not.toContain("provider-id");
    expect(openRecoveryToken(a,secret,now)).toBe("provider-id");
    expect(openRecoveryToken(a,"different-secret",now)).toBeNull();
    expect(openRecoveryToken(a,secret,now+900001)).toBeNull();
    const tampered=(a[0]==="A"?"B":"A")+a.slice(1);
    expect(openRecoveryToken(tampered,secret,now)).toBeNull();
  });
});

describe("future operation policy guards",()=>{
  it("requires trusted team, assignment, consent/evidence for verification and approval for publishing",()=>{
    const verifier:StaffIdentity={...identity(),roles:["verifier"]};
    const scope={assignedTo:verifier.userId,confirmedTeamAccess:true,consentValid:true,evidenceApproved:true};
    expect(authorize(verifier,"verification.complete",scope)).toBe(true);
    expect(authorize(verifier,"verification.complete",{...scope,evidenceApproved:false})).toBe(false);
    expect(authorize(verifier,"verification.complete",{...scope,confirmedTeamAccess:false})).toBe(false);
    const publisher:StaffIdentity={...identity(),roles:["publisher"]};
    expect(authorize(publisher,"job.publish",{confirmedTeamAccess:true,jobApproved:true})).toBe(true);
    expect(authorize(publisher,"job.publish",{confirmedTeamAccess:true})).toBe(false);
  });
});

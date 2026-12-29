import { describe,it,expect,vi } from "vitest";
import { employerIntake,professionalIntake,contactIntake } from "@/domains/intake/schemas";
import { makeIntakePlan,submissionIdentity,receiptPattern,type StagedRow } from "@/domains/intake/plan";
import { submitIntake,type IntakeStore } from "@/server/intake/submit";
import { getIntakeConfig } from "@/config/intake-env";
import { readBoundedJson } from "@/server/security/bounded-json";
import type { ValidIntake } from "@/domains/intake/contracts";
import manifest1 from "../../appwrite/schema/001-phase-one.json";
import manifest2 from "../../appwrite/schema/002-phase-two.json";
const secret="synthetic-secret".repeat(4),team="staff-team";
const base={email:"synthetic@example.invalid",phone:"+919999999999",city:"Pune",discipline:"bim",consent:true,policyVersion:"approved-test",idempotencyKey:"302254dc-dfa5-4256-9e20-1ba26a7f8fab"};
const professional=():ValidIntake=>({kind:"professional",payload:professionalIntake.parse({...base,fullName:"Synthetic Candidate",experienceMonths:12,availability:"available_now"})});
const employer=():ValidIntake=>({kind:"employer",payload:employerIntake.parse({...base,companyName:"Synthetic Studio",contactName:"Synthetic Manager",roleTitle:"BIM coordinator",openings:2,urgency:"flexible"})});
const contact=():ValidIntake=>({kind:"contact",payload:contactIntake.parse({name:"Synthetic Contact",email:base.email,category:"privacy_withdrawal",message:"Please withdraw my recruitment processing consent.",relatedRef:"AG-"+base.idempotencyKey,privacyPurpose:"recruitment_processing",consent:true,policyVersion:base.policyVersion,idempotencyKey:base.idempotencyKey})});

function store(){
  const committed=new Map<string,StagedRow>(),tx=new Map<string,StagedRow[]>();let serial=0;
  const api:IntakeStore={
    readReceipt:vi.fn(async id=>{const row=committed.get("intake_submissions:"+id);return row?{$id:row.rowId,...row.data}:null;}),
    hasProfessionalMatch:vi.fn(async()=>false),
    begin:vi.fn(async()=>{const id="tx-"+(++serial);tx.set(id,[]);return id;}),
    stage:vi.fn(async(id,row)=>{tx.get(id)!.push(row);}),
    commit:vi.fn(async id=>{const rows=tx.get(id)!;if(rows.some(row=>committed.has(row.tableId+":"+row.rowId)))throw new Error("conflict");for(const row of rows)committed.set(row.tableId+":"+row.rowId,row);tx.delete(id);}),
    rollback:vi.fn(async id=>{tx.delete(id);}),
  };
  return {api,committed,tx};
}
describe("Phase 2 intake schemas and plan",()=>{
  it("rejects injected ownership/status/consent sharing and invalid privacy requests",()=>{
    expect(professionalIntake.safeParse({...professional().payload,ownerId:"attacker"}).success).toBe(false);
    expect(professionalIntake.safeParse({...professional().payload,shareWithEmployers:true}).success).toBe(false);
    expect(employerIntake.safeParse({...employer().payload,consent:false}).success).toBe(false);
    expect(contactIntake.safeParse({...contact().payload,relatedRef:undefined}).success).toBe(false);
    expect(contactIntake.safeParse({...contact().payload,category:"general"}).success).toBe(false);
  });
  it("maps all records to additive manifest, keeps PII out of receipts/audit/outbox, uses no client roles",()=>{
    const tables=new Map(manifest1.tables.map(table=>[table.id,{cols:new Set(table.columns.map(c=>c.key)),required:table.columns.filter(c=>c.required).map(c=>c.key)}]));
    for(const table of manifest2.tables)for(const c of table.columns)tables.get(table.id)!.cols.add(c.key);
    for(const intake of [employer(),professional(),contact()]){
      const identity=submissionIdentity(intake,team,secret),plan=makeIntakePlan(intake,team,identity,true);
      expect(plan.reference).toMatch(receiptPattern);
      for(const row of plan.records){
        const spec=tables.get(row.tableId)!;
        expect(Object.keys(row.data).every(key=>spec.cols.has(key))).toBe(true);
        expect(spec.required.every(key=>Object.hasOwn(row.data,key))).toBe(true);
        if(["intake_submissions","audit_logs","notification_outbox"].includes(row.tableId)){
          expect(JSON.stringify(row)).not.toContain(base.email);
          expect(JSON.stringify(row)).not.toContain(base.phone);
        }
      }
      expect(plan.records.filter(row=>row.tableId==="consent_records")).toHaveLength(1);
      expect(plan.records.find(row=>row.tableId==="notification_outbox"&&row.data.channel==="guest_email")?.data.status).toBe("blocked_provider");
      expect(plan.records.every(row=>!Object.hasOwn(row.data,"ownerId"))).toBe(true);
    }
  });
  it("records optional marketing separately, never consent to introduction, guest send opt-in",()=>{
    const intake=professional();if(intake.kind!=="professional")throw Error("invalid");
    intake.payload.marketingConsent=true;
    const plan=makeIntakePlan(intake,team,submissionIdentity(intake,team,secret),false,new Date(),undefined,true);
    expect(plan.records.filter(row=>row.tableId==="consent_records").map(row=>row.data.purpose)).toEqual(["recruitment_processing","marketing"]);
    expect(plan.records.find(row=>row.data.channel==="guest_email")?.data.status).toBe("pending");
  });
});
describe("atomic idempotent ingestion (provider simulated)",()=>{
  it("commits subject, receipt, consent, audit and outbox; exact retry returns same reference",async()=>{
    const {api,committed}=store();
    const first=await submitIntake(api,employer(),team,secret);
    const retry=await submitIntake(api,employer(),team,secret);
    expect(first.kind).toBe("created");expect(retry.kind).toBe("replayed");
    if(first.kind==="conflict"||retry.kind==="conflict")throw Error("bad receipt");
    expect(retry.receipt).toEqual(first.receipt);
    expect(committed.size).toBe(6);
    expect(api.begin).toHaveBeenCalledTimes(1);
  });
  it("same key with changed details or different kind conflicts without disclosing prior PII",async()=>{
    const {api,committed}=store();
    await submitIntake(api,employer(),team,secret);
    const modified=employer();if(modified.kind==="employer")modified.payload.openings=3;
    expect(await submitIntake(api,modified,team,secret)).toEqual({kind:"conflict"});
    expect(await submitIntake(api,professional(),team,secret)).toEqual({kind:"conflict"});
    expect(committed.size).toBe(6);
  });
  it("matching contacts always create independent pending review records, never overwrite",async()=>{
    const {api,committed}=store();
    await submitIntake(api,professional(),team,secret);
    vi.mocked(api.hasProfessionalMatch).mockResolvedValue(true);
    const second=professional();second.payload.idempotencyKey="96f92378-b166-4b58-9b67-76154dc9651a";
    await submitIntake(api,second,team,secret);
    expect([...committed.values()].filter(row=>row.tableId==="professionals")).toHaveLength(2);
    expect([...committed.values()].some(row=>row.tableId==="intake_submissions"&&row.data.duplicateHint===true)).toBe(true);
  });
  it("partial stage fails, rolls back and never acknowledges absent receipt",async()=>{
    const {api,committed}=store();
    vi.mocked(api.stage).mockRejectedValueOnce(new Error("unavailable"));
    await expect(submitIntake(api,professional(),team,secret)).rejects.toThrow();
    expect(api.rollback).toHaveBeenCalled();expect(committed.size).toBe(0);
  });
  it("ambiguous commit reconciles confirmed receipt, never guesses if absent",async()=>{
    const other=store();
    vi.mocked(other.api.commit).mockImplementationOnce(async tx=>{for(const row of other.tx.get(tx)!)other.committed.set(row.tableId+":"+row.rowId,row);throw new Error("lost response");});
    expect((await submitIntake(other.api,employer(),team,secret)).kind).toBe("replayed");
    const absent=store();vi.mocked(absent.api.commit).mockRejectedValue(new Error("lost response"));
    await expect(submitIntake(absent.api,employer(),team,secret)).rejects.toThrow("Submission not confirmed");
    expect(absent.committed.size).toBe(0);
  });
  it("concurrent identical submissions resolve one committed set",async()=>{
    const {api,committed}=store();
    const result=await Promise.all([submitIntake(api,employer(),team,secret),submitIntake(api,employer(),team,secret)]);
    expect(result.map(r=>r.kind).sort()).toEqual(["created","replayed"]);
    expect(committed.size).toBe(6);
  });
});
describe("release gates and request bounds",()=>{
  it("requires all approvals and isolated secret, HTTPS on Vercel",()=>{
    const env={APPWRITE_ENDPOINT:"https://appwrite.example.invalid/v1",APPWRITE_PROJECT_ID:"dev",APPWRITE_DATABASE_ID:"db",APPWRITE_STAFF_TEAM_ID:"team",APPWRITE_RUNTIME_API_KEY:"synthetic-runtime",APPWRITE_AUTH_ENABLED:"true",APPWRITE_AUTH_API_KEY:"synthetic-auth",APPWRITE_LOGIN_RATE_SECRET:"l".repeat(32),APP_BASE_URL:"https://guild.example.invalid",AEC_INTAKE_ENABLED:"true",AEC_INTAKE_STAGING_VERIFIED:"true",AEC_CONSENT_APPROVED:"true",AEC_OUTBOX_VERIFIED:"true",AEC_CONSENT_POLICY_VERSION:"v1",AEC_CONSENT_POLICY_URL:"https://guild.example.invalid/privacy",AEC_INTAKE_HMAC_SECRET:secret,TURNSTILE_SITE_KEY:"synthetic-site",TURNSTILE_SECRET_KEY:"synthetic-key"};
    expect(getIntakeConfig(env)).not.toBeNull();
    expect(getIntakeConfig({...env,AEC_CONSENT_APPROVED:"false"})).toBeNull();
    expect(getIntakeConfig({...env,AEC_OUTBOX_VERIFIED:"false"})).toBeNull();
    expect(getIntakeConfig({...env,APPWRITE_LOGIN_RATE_SECRET:secret})).toBeNull();
    expect(getIntakeConfig({...env,APPWRITE_AUTH_ENABLED:"false"})).toBeNull();
    expect(getIntakeConfig({...env,APP_BASE_URL:"http://localhost:3000",VERCEL:"1"})).toBeNull();
  });
  it("rejects oversized actual bytes and non-JSON",async()=>{
    const make=(body:string,type="application/json")=>new Request("https://guild.example.invalid",{method:"POST",headers:{"content-type":type},body});
    expect(await readBoundedJson(make('{"a":1}'))).toEqual({ok:true,value:{a:1}});
    expect(await readBoundedJson(make("a".repeat(16385)))).toEqual({ok:false,code:"TOO_LARGE"});
    expect(await readBoundedJson(make("x","text/plain"))).toEqual({ok:false,code:"BAD_REQUEST"});
  });
});

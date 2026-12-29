import { randomUUID } from "node:crypto";
import { describe,it,expect,vi } from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("@/server/auth/session",()=>({currentStaff:vi.fn()}));
import { executeCommand } from "@/server/recruitment/commands";
import { Data } from "@/server/recruitment/data";
import { commandSchema,allows,type Command } from "@/domains/recruitment/contracts";
import { stableRowId } from "@/domains/intake/plan";
import {fixture,manager,recruiter,config,now,date} from "../helpers/recruitment-fixture";
describe("Phase 3 recruitment invariants",()=>{
  it("strictly validates commands and disallows skipped workflow states",()=>{
    const c={action:"assign_lead",id:"lead",revision:1,assignee:"recruiter",op:randomUUID()};
    expect(commandSchema.safeParse({...c,teamId:"attacker"}).success).toBe(false);
    expect(commandSchema.safeParse({...c,revision:0}).success).toBe(false);
    expect(allows("lead","new","qualified")).toBe(false);
    expect(allows("submission","shortlisted","introduced")).toBe(false);
    expect(allows("submission","offer","hired")).toBe(true);
  });
  it("denies owner without recruiting role, recruiter assignment, cross-team and other owners",async()=>{
    const f=fixture();
    expect(await f.exec({action:"assign_lead",id:"lead",revision:1,assignee:"manager"},recruiter)).toEqual({kind:"denied"});
    expect(await f.exec({action:"lead_stage",id:"lead",revision:1,target:"closed",reason:"Closed"}, {...manager,roles:["owner"]})).toEqual({kind:"denied"});
    f.lead("alien","other");f.grant("alien","employer_lead","hiring_request_processing");
    expect(await f.exec({action:"lead_stage",id:"alien",revision:1,target:"closed",reason:"Closed"})).toEqual({kind:"denied"});
    f.lead("other-owner","team","someone-else");f.grant("other-owner","employer_lead","hiring_request_processing");
    expect(await f.exec({action:"lead_stage",id:"other-owner",revision:1,target:"closed",reason:"Closed"},recruiter)).toEqual({kind:"denied"});
    expect(f.tables.updateRow).not.toHaveBeenCalled();
  });
  it("converts once, records audit and receipt, replays exact op and rejects stale revision",async()=>{
    const f=fixture(),c={action:"convert_lead",id:"lead",revision:1,attested:true,op:randomUUID()};
    expect(await f.exec(c)).toEqual({kind:"saved"});
    expect(await f.exec(c)).toEqual({kind:"replayed"});
    expect(await f.exec({...c,revision:2})).toEqual({kind:"conflict"});
    expect(await f.exec({...c,op:randomUUID()})).toEqual({kind:"conflict"});
    expect(f.get("employer_leads","lead")?.status).toBe("converted");
    expect([...f.committed].filter(([k])=>k.startsWith("hiring_requirements:"))).toHaveLength(1);
    expect([...f.committed].filter(([k])=>k.startsWith("audit_logs:"))).toHaveLength(1);
  });
  it("rolls back conversion on audit failure; reconciles an ambiguous commit",async()=>{
    const f=fixture(),c={action:"convert_lead",id:"lead",revision:1,attested:true,op:randomUUID()};
    f.state.failOn="audit_logs";
    expect(await f.exec(c)).toEqual({kind:"unconfirmed"});
    expect(f.get("employer_leads","lead")?.status).toBe("qualified");
    expect(f.get("hiring_requirements",stableRowId("requirement:lead"))).toBeUndefined();
    f.state.failOn="";f.state.ambiguous=true;
    expect(await f.exec(c)).toEqual({kind:"replayed"});
    expect(f.get("employer_leads","lead")?.status).toBe("converted");
  });
  it("blocks an unapproved mandate and keeps candidate stages independent for two mandates",async()=>{
    const f=fixture();
    expect(await f.exec({action:"convert_lead",id:"lead",revision:1,attested:true})).toEqual({kind:"saved"});
    const req=stableRowId("requirement:lead");
    expect(await f.exec({action:"requirement_stage",id:req,revision:f.get("hiring_requirements",req)!.revision,target:"approved",reason:"Terms",reference:"TERMS-1"})).toEqual({kind:"blocked"});
    f.lead("lead2");f.grant("lead2","employer_lead","hiring_request_processing");const req2=await f.mandate("lead2");
    expect(await f.exec({action:"approve_organization",id:req,revision:1,reference:"REVIEW-1",attested:true})).toEqual({kind:"saved"});
    expect(await f.exec({action:"requirement_stage",id:req,revision:f.get("hiring_requirements",req)!.revision,target:"approved",reason:"Terms",reference:"TERMS-1"})).toEqual({kind:"saved"});
    expect(await f.exec({action:"requirement_stage",id:req,revision:f.get("hiring_requirements",req)!.revision,target:"active",reason:"Activate"})).toEqual({kind:"saved"});
    const sub=await f.shortlist(req);
    expect(await f.exec({action:"link_candidate",id:req2,revision:f.get("hiring_requirements",req2)!.revision,candidateId:"candidate"},recruiter)).toEqual({kind:"saved"});
    expect(f.get("candidate_submissions",sub)?.stage).toBe("shortlisted");
    expect(f.get("candidate_submissions",stableRowId("submission:"+req2+":candidate"))?.stage).toBe("sourced");
    expect(f.get("professionals","candidate")?.status).toBe("active");
    expect(await f.exec({action:"link_candidate",id:req,revision:f.get("hiring_requirements",req)!.revision,candidateId:"candidate"},recruiter)).toEqual({kind:"conflict"});
  });
  it("requires separate scoped consent, records introduction/interview and fills capacity exactly once",async()=>{
    const f=fixture(),req=await f.mandate(),sub=await f.shortlist(req);
    const approve={action:"approve_introduction",id:sub,revision:3,reference:"CONSENT-1",attested:true,expiresAt:new Date(now+7*86400000).toISOString()};
    expect(await f.exec({action:"record_introduction",id:sub,revision:3,reference:"DISCLOSURE-1",attested:true})).toEqual({kind:"denied"});
    expect(await executeCommand(f.db,manager,{...config,introductionEnabled:false},commandSchema.parse({...approve,op:randomUUID()}),[],now)).toEqual({kind:"blocked"});
    expect(await f.exec(approve)).toEqual({kind:"saved"});
    expect(await f.exec({action:"record_introduction",id:sub,revision:4,reference:"DISCLOSURE-1",attested:true})).toEqual({kind:"saved"});
    const op=randomUUID();
    expect(await f.exec({action:"schedule_interview",id:sub,revision:5,scheduledAt:new Date(now+3600000).toISOString(),format:"video",reference:"INTERVIEW-1",attested:true,op},recruiter)).toEqual({kind:"saved"});
    const iid=stableRowId("interview:team:"+op);
    expect(await f.exec({action:"submission_stage",id:sub,revision:6,target:"offer",reason:"Offer"},recruiter)).toEqual({kind:"blocked"});
    expect(await f.exec({action:"interview_status",id:iid,revision:1,target:"completed",reason:"Interview completed"},recruiter,config,now+7200000)).toEqual({kind:"saved"});
    expect(await f.exec({action:"submission_stage",id:sub,revision:f.get("candidate_submissions",sub)!.revision,target:"offer",reason:"Offer recorded"},recruiter,config,now+7200000)).toEqual({kind:"saved"});
    const hired={action:"submission_stage",id:sub,revision:f.get("candidate_submissions",sub)!.revision,target:"hired",reason:"Employer confirmed hire",op:randomUUID()};
    expect(await f.exec(hired,recruiter,config,now+7200000)).toEqual({kind:"saved"});
    expect(await f.exec(hired,recruiter,config,now+7200000)).toEqual({kind:"replayed"});
    expect(f.get("hiring_requirements",req)).toMatchObject({status:"filled",filledCount:1});
  });
  it("blocks interview after scoped revocation and all candidate reads after processing withdrawal",async()=>{
    const f=fixture(),req=await f.mandate(),sub=await f.shortlist(req);
    expect(await f.exec({action:"approve_introduction",id:sub,revision:3,reference:"CONSENT-1",attested:true,expiresAt:new Date(now+7*86400000).toISOString()})).toEqual({kind:"saved"});
    expect(await f.exec({action:"record_introduction",id:sub,revision:4,reference:"SHARED-1",attested:true})).toEqual({kind:"saved"});
    expect(await f.exec({action:"revoke_introduction",id:sub,revision:5,reference:"WITHDRAW-1",attested:true})).toEqual({kind:"saved"});
    expect(await f.exec({action:"schedule_interview",id:sub,revision:6,scheduledAt:new Date(now+3600000).toISOString(),format:"video",reference:"INTERVIEW-1",attested:true},recruiter)).toEqual({kind:"blocked"});
    f.set("consent_records","withdraw-processing",{...f.get("consent_records","grant-candidate"),$id:"withdraw-processing",status:"withdrawn",eventOf:"grant-candidate",withdrawnAt:date});
    await expect(new Data(f.db,manager).submission(sub)).rejects.toMatchObject({code:"blocked"});
  });
  it("creates a scoped follow-up, protects revision and blocks reassignment while an open task exists",async()=>{
    const f=fixture(),op=randomUUID();
    expect(await f.exec({action:"create_followup",id:"lead",revision:1,entityType:"employer_lead",dueAt:new Date(now+86400000).toISOString(),summary:"Review requirement",op},recruiter)).toEqual({kind:"saved"});
    const id=stableRowId("followup:team:"+op);
    expect(f.get("follow_ups",id)).toMatchObject({assignedTo:"recruiter",status:"open"});
    expect(await f.exec({action:"assign_lead",id:"lead",revision:2,assignee:"recruiter"})).toEqual({kind:"invalid"});
    expect(await f.exec({action:"assign_lead",id:"lead",revision:2,assignee:"manager"})).toEqual({kind:"blocked"});
    expect(await f.exec({action:"followup_status",id,revision:1,target:"completed",reason:"Handled review"},recruiter)).toEqual({kind:"saved"});
    expect(f.get("follow_ups",id)?.status).toBe("completed");
    expect(await f.exec({action:"assign_lead",id:"lead",revision:f.get("employer_leads","lead")!.revision,assignee:"manager"})).toEqual({kind:"saved"});
    expect(f.get("employer_leads","lead")?.ownerId).toBe("manager");
  });
  it("prevents two simultaneous hires from overfilling one remaining opening",async()=>{
    const f=fixture(),req=await f.mandate(),a=await f.shortlist(req);
    f.candidate("candidate2");f.grant("candidate2","professional","recruitment_processing");
    const b=await f.shortlist(req,"candidate2");
    for(const sub of [a,b]){
      expect(await f.exec({action:"approve_introduction",id:sub,revision:3,reference:"CONSENT-1",attested:true,expiresAt:new Date(now+7*86400000).toISOString()})).toEqual({kind:"saved"});
      expect(await f.exec({action:"record_introduction",id:sub,revision:4,reference:"DISCLOSURE-1",attested:true})).toEqual({kind:"saved"});
      const op=randomUUID();
      expect(await f.exec({action:"schedule_interview",id:sub,revision:5,scheduledAt:new Date(now+3600000).toISOString(),format:"video",reference:"INTERVIEW-1",attested:true,op},recruiter)).toEqual({kind:"saved"});
      expect(await f.exec({action:"interview_status",id:stableRowId("interview:team:"+op),revision:1,target:"completed",reason:"Interview completed"},recruiter,config,now+7200000)).toEqual({kind:"saved"});
      expect(await f.exec({action:"submission_stage",id:sub,revision:f.get("candidate_submissions",sub)!.revision,target:"offer",reason:"Offer recorded"},recruiter,config,now+7200000)).toEqual({kind:"saved"});
    }
    const results=await Promise.all([a,b].map(id=>f.exec({action:"submission_stage",id,revision:f.get("candidate_submissions",id)!.revision,target:"hired",reason:"Hiring confirmed"},recruiter,config,now+7200000)));
    expect(results.map(r=>r.kind).sort()).toEqual(["conflict","saved"]);
    expect(f.get("hiring_requirements",req)).toMatchObject({filledCount:1,status:"filled"});
    expect([a,b].filter(id=>f.get("candidate_submissions",id)?.stage==="hired")).toHaveLength(1);
  });
  it("detects concurrent conversion conflicts with a single committed requirement",async()=>{
    const f=fixture(),command={action:"convert_lead",id:"lead",revision:1,attested:true} as const;
    const a=commandSchema.parse({...command,op:randomUUID()}) as Command,b=commandSchema.parse({...command,op:randomUUID()}) as Command;
    const results=await Promise.all([executeCommand(f.db,manager,config,a,["recruiter"],now),executeCommand(f.db,manager,config,b,["recruiter"],now)]);
    expect(results.map(r=>r.kind).sort()).toEqual(["conflict","saved"]);
    expect([...f.committed.keys()].filter(k=>k.startsWith("hiring_requirements:"))).toHaveLength(1);
  });
});

describe("Phase 6 privacy and integration regressions",()=>{
  it("allows verified specific withdrawal after hiring and general processing withdrawal, without reading PII",async()=>{
    const f=fixture(),req=await f.mandate(),id=await f.shortlist(req);
    expect(await f.exec({action:"approve_introduction",id,revision:3,reference:"CONSENT-1",attested:true,expiresAt:new Date(now+86400000).toISOString()})).toEqual({kind:"saved"});
    const s=f.get("candidate_submissions",id)!;
    f.set("candidate_submissions",id,{...s,stage:"hired",revision:5});
    f.set("consent_records","general-withdrawal",{...f.get("consent_records","grant-candidate"),$id:"general-withdrawal",eventOf:"grant-candidate",status:"withdrawn",withdrawnAt:date});
    const c={action:"revoke_introduction",id,revision:5,reference:"WITHDRAW-1",attested:true,op:randomUUID()};
    expect(await f.exec(c,recruiter)).toEqual({kind:"denied"});
    f.tables.getRow.mockClear();
    expect(await f.exec(c,manager,{...config,introductionEnabled:false},now+3*86400000)).toEqual({kind:"saved"});
    expect(await f.exec(c)).toEqual({kind:"replayed"});
    expect(f.get("candidate_submissions",id)).toMatchObject({stage:"hired",revision:6});
    const share=f.get("profile_shares",stableRowId("share:"+id))!;
    expect(share.status).toBe("revoked");
    expect(f.get("consent_records",stableRowId("withdrawal:"+share.consentRecordId))).toMatchObject({status:"withdrawn",purpose:"employer_introduction"});
    expect(f.tables.getRow.mock.calls.every(([p])=>!["professionals","employer_leads","organizations","hiring_requirements"].includes(p.tableId))).toBe(true);
    await expect(new Data(f.db,manager).submission(id)).rejects.toThrow();
  });
  it("rejects tampered scoped consent linkage on the privacy-only path",async()=>{
    const f=fixture(),req=await f.mandate(),id=await f.shortlist(req);
    expect(await f.exec({action:"approve_introduction",id,revision:3,reference:"CONSENT-1",attested:true,expiresAt:new Date(now+86400000).toISOString()})).toEqual({kind:"saved"});
    const cid=stableRowId("introduction-consent:"+id);
    f.set("consent_records",cid,{...f.get("consent_records",cid),scopeRef:"wrong-mandate"});
    expect(await f.exec({action:"revoke_introduction",id,revision:4,reference:"WITHDRAW-1",attested:true})).toEqual({kind:"blocked"});
    expect(f.get("profile_shares",stableRowId("share:"+id))?.status).toBe("approved");
  });
  it("rolls back an introduction approval racing general candidate withdrawal",async()=>{
    const f=fixture(),req=await f.mandate(),id=await f.shortlist(req);
    const commit=f.tables.updateTransaction.getMockImplementation()!;
    let once=false;
    f.tables.updateTransaction.mockImplementation(async p=>{
      if(p.commit&&!once){
        once=true;
        const c=f.get("professionals","candidate")!;
        f.set("professionals","candidate",{...c,revision:Number(c.revision??1)+1});
        f.set("consent_records","race-withdrawal",{...f.get("consent_records","grant-candidate"),$id:"race-withdrawal",status:"withdrawn",eventOf:"grant-candidate",withdrawnAt:date});
      }
      return commit(p);
    });
    expect(await f.exec({action:"approve_introduction",id,revision:3,reference:"CONSENT-1",attested:true,expiresAt:new Date(now+86400000).toISOString()})).toEqual({kind:"conflict"});
    expect(f.get("profile_shares",stableRowId("share:"+id))).toBeUndefined();
    expect(f.get("candidate_submissions",id)?.stage).toBe("shortlisted");
  });
  it("blocks old notice version and a concurrently paused mandate",async()=>{
    const f=fixture(),req=await f.mandate(),id=await f.shortlist(req);
    expect(await f.exec({action:"approve_introduction",id,revision:3,reference:"CONSENT-1",attested:true,expiresAt:new Date(now+86400000).toISOString()})).toEqual({kind:"saved"});
    const c={action:"record_introduction",id,revision:4,reference:"DISCLOSURE-1",attested:true};
    expect(await f.exec(c,manager,{...config,AEC_INTRODUCTION_NOTICE_VERSION:"new-policy"})).toEqual({kind:"blocked"});
    const commit=f.tables.updateTransaction.getMockImplementation()!;
    let once=false;
    f.tables.updateTransaction.mockImplementation(async p=>{
      if(p.commit&&!once){once=true;const row=f.get("hiring_requirements",req)!;f.set("hiring_requirements",req,{...row,status:"on_hold",revision:Number(row.revision)+1});}
      return commit(p);
    });
    expect(await f.exec(c)).toEqual({kind:"conflict"});
    expect(f.get("candidate_submissions",id)?.stage).toBe("shortlisted");
  });
});

import { randomUUID } from "node:crypto";
import { describe,it,expect,vi } from "vitest";
import type { TablesDB } from "node-appwrite";
vi.mock("server-only",()=>({}));
vi.mock("@/server/auth/session",()=>({currentStaff:vi.fn()}));
import { executeCommand } from "@/server/recruitment/commands";
import { Data } from "@/server/recruitment/data";
import { commandSchema,allows,type Command } from "@/domains/recruitment/contracts";
import { stableRowId } from "@/domains/intake/plan";
import type { StaffIdentity } from "@/domains/identity/staff";
import type { getRecruitmentConfig } from "@/config/recruitment-env";
import phase1 from "../../appwrite/schema/001-phase-one.json";
import phase2 from "../../appwrite/schema/002-phase-two.json";
import phase3 from "../../appwrite/schema/003-phase-three.json";
type Row={$id:string;[key:string]:unknown};
type Params={tableId:string;rowId:string;transactionId?:string;permissions?:unknown[];data?:Record<string,unknown>;queries?:string[]};
const now=Date.parse("2026-12-28T12:00:00Z"),date=new Date(now).toISOString();
const manager:StaffIdentity={userId:"manager",teamId:"team",roles:["manager"],active:true,displayName:"Synthetic Manager"};
const recruiter:StaffIdentity={...manager,userId:"recruiter",roles:["recruiter"]};
const config={AEC_RECRUITMENT_ENABLED:"true",AEC_RECRUITMENT_STAGING_VERIFIED:"true",AEC_RECRUITMENT_HMAC_SECRET:"synthetic-only-secret".repeat(3),AEC_INTRODUCTION_VERIFIED:"true",AEC_INTRODUCTION_NOTICE_VERSION:"test-v1",introductionEnabled:true,APP_BASE_URL:"https://guild.example.invalid"} satisfies NonNullable<ReturnType<typeof getRecruitmentConfig>>;
const manifest=new Map<string,{fields:Set<string>;required:Set<string>}>();
for(const version of [phase1,phase2,phase3])for(const table of version.tables){
  const spec=manifest.get(table.id)??{fields:new Set<string>(),required:new Set<string>()};
  for(const col of table.columns){spec.fields.add(col.key);if(col.required)spec.required.add(col.key);}
  manifest.set(table.id,spec);
}
function fixture(){
  const committed=new Map<string,Row>(),txs=new Map<string,{rows:Map<string,Row>;changes:Set<string>;baseline:Map<string,Row>}>();
  const key=(table:string,id:string)=>table+":"+id;
  const set=(table:string,id:string,data:Record<string,unknown>)=>committed.set(key(table,id),{$id:id,...data});
  const get=(table:string,id:string)=>committed.get(key(table,id));
  const grant=(id:string,subjectType:string,purpose:string)=>set("consent_records","grant-"+id,{teamId:"team",subjectType,subjectId:id,purpose,policyVersion:"test",status:"granted",source:"synthetic",grantedAt:date});
  const lead=(id:string,teamId="team",ownerId="recruiter")=>set("employer_leads",id,{teamId,ownerId,revision:1,status:"qualified",companyName:"Synthetic Employer",contactName:"Synthetic",email:"contact@example.invalid",phone:"+910000000001",disciplineId:"bim",roleTitle:"BIM Coordinator",city:"Pune",openings:1,urgency:"flexible"});
  const candidate=(id:string,teamId="team",ownerId="recruiter")=>set("professionals",id,{teamId,ownerId,status:"active",fullName:"Synthetic Candidate",disciplineId:"bim",city:"Pune",experienceMonths:30,availability:"available_now"});
  lead("lead");grant("lead","employer_lead","hiring_request_processing");
  candidate("candidate");grant("candidate","professional","recruitment_processing");
  set("staff_profiles","recruiter",{teamId:"team",authUserId:"recruiter",displayName:"Synthetic Recruiter",active:true,timezone:"Asia/Kolkata"});
  set("staff_profiles","manager",{teamId:"team",authUserId:"manager",displayName:"Synthetic Manager",active:true,timezone:"Asia/Kolkata"});
  const rows=(tx?:string)=>tx?txs.get(tx)!.rows:committed;
  const state={failOn:"",ambiguous:false};
  const tables={
    getRow:vi.fn(async(p:Params)=>{const row=rows(p.transactionId).get(key(p.tableId,p.rowId));if(!row)throw {code:404};return row;}),
    listRows:vi.fn(async(p:Params)=>{
      let found=[...rows(p.transactionId)].filter(([k])=>k.startsWith(p.tableId+":")).map(([,v])=>v);
      let limit=25;
      for(const text of p.queries??[]){const q=JSON.parse(text);if(q.method==="equal")found=found.filter(r=>q.values.includes(r[q.attribute]));if(q.method==="limit")limit=q.values[0];}
      return {rows:found.slice(0,limit),total:found.length};
    }),
    createTransaction:vi.fn(async()=>{const id=randomUUID();txs.set(id,{rows:new Map(committed),changes:new Set(),baseline:new Map(committed)});return {$id:id};}),
    createRow:vi.fn(async(p:Params)=>{
      expect(p.permissions).toEqual([]);expect(p.transactionId).toBeTruthy();
      if(p.tableId===state.failOn)throw Error("provider unavailable");
      const spec=manifest.get(p.tableId)!;expect(spec).toBeTruthy();
      expect(Object.keys(p.data!).every(field=>spec.fields.has(field))).toBe(true);
      expect([...spec.required].every(field=>p.data![field]!==undefined)).toBe(true);
      const k=key(p.tableId,p.rowId),map=rows(p.transactionId);
      if(map.has(k))throw {code:409};
      map.set(k,{$id:p.rowId,...p.data});txs.get(p.transactionId!)!.changes.add(k);return {};
    }),
    updateRow:vi.fn(async(p:Params)=>{
      expect(p.permissions).toEqual([]);expect(p.transactionId).toBeTruthy();
      const spec=manifest.get(p.tableId)!;expect(Object.keys(p.data!).every(field=>spec.fields.has(field))).toBe(true);
      const k=key(p.tableId,p.rowId),map=rows(p.transactionId);
      if(!map.has(k))throw {code:404};
      map.set(k,{...map.get(k)!,...p.data});txs.get(p.transactionId!)!.changes.add(k);return {};
    }),
    updateTransaction:vi.fn(async(p:{transactionId:string;commit?:boolean;rollback?:boolean})=>{
      const tx=txs.get(p.transactionId)!;
      if(p.commit){for(const k of tx.changes)if(committed.get(k)!==tx.baseline.get(k))throw {code:409};
        for(const k of tx.changes)committed.set(k,tx.rows.get(k)!);
        txs.delete(p.transactionId);if(state.ambiguous)throw Error("lost confirmation");return {status:"committed"};}
      txs.delete(p.transactionId);return {status:"rolledback"};
    })
  };
  const db={databaseId:"db",tables:tables as unknown as TablesDB};
  async function exec(c:Record<string,unknown>,actor=manager,cfg=config,time=now){
    const parsed=commandSchema.parse({op:randomUUID(),...c});
    return executeCommand(db,actor,cfg,parsed,["recruiter","manager"],time);
  }
  async function mandate(id="lead"){
    expect(await exec({action:"convert_lead",id,revision:1,attested:true})).toEqual({kind:"saved"});
    const req=stableRowId("requirement:"+id);
    expect(await exec({action:"approve_organization",id:req,revision:1,reference:"REVIEW-001",attested:true})).toEqual({kind:"saved"});
    expect(await exec({action:"requirement_stage",id:req,revision:1,target:"approved",reason:"Accepted terms",reference:"AGREEMENT-001"})).toEqual({kind:"saved"});
    expect(await exec({action:"requirement_stage",id:req,revision:2,target:"active",reason:"Activate mandate"})).toEqual({kind:"saved"});
    return req;
  }
  async function shortlist(req:string,id="candidate"){
    expect(await exec({action:"link_candidate",id:req,revision:get("hiring_requirements",req)!.revision,candidateId:id},recruiter)).toEqual({kind:"saved"});
    const sub=stableRowId("submission:"+req+":"+id);
    expect(await exec({action:"submission_stage",id:sub,revision:1,target:"screened",reason:"Completed screen",screening:"Reviewed self-reported skills"},recruiter)).toEqual({kind:"saved"});
    expect(await exec({action:"submission_stage",id:sub,revision:2,target:"shortlisted",reason:"Meets internal criteria"},recruiter)).toEqual({kind:"saved"});
    return sub;
  }
  return {db,committed,txs,tables,state,get,set,grant,lead,candidate,exec,mandate,shortlist};
}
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
    expect(await f.exec({action:"requirement_stage",id:req,revision:1,target:"approved",reason:"Terms",reference:"TERMS-1"})).toEqual({kind:"blocked"});
    f.lead("lead2");f.grant("lead2","employer_lead","hiring_request_processing");const req2=await f.mandate("lead2");
    expect(await f.exec({action:"approve_organization",id:req,revision:1,reference:"REVIEW-1",attested:true})).toEqual({kind:"saved"});
    expect(await f.exec({action:"requirement_stage",id:req,revision:1,target:"approved",reason:"Terms",reference:"TERMS-1"})).toEqual({kind:"saved"});
    expect(await f.exec({action:"requirement_stage",id:req,revision:2,target:"active",reason:"Activate"})).toEqual({kind:"saved"});
    const sub=await f.shortlist(req);
    expect(await f.exec({action:"link_candidate",id:req2,revision:3,candidateId:"candidate"},recruiter)).toEqual({kind:"saved"});
    expect(f.get("candidate_submissions",sub)?.stage).toBe("shortlisted");
    expect(f.get("candidate_submissions",stableRowId("submission:"+req2+":candidate"))?.stage).toBe("sourced");
    expect(f.get("professionals","candidate")?.status).toBe("active");
    expect(await f.exec({action:"link_candidate",id:req,revision:4,candidateId:"candidate"},recruiter)).toEqual({kind:"conflict"});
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
    expect(await f.exec({action:"submission_stage",id:sub,revision:6,target:"offer",reason:"Offer recorded"},recruiter,config,now+7200000)).toEqual({kind:"saved"});
    const hired={action:"submission_stage",id:sub,revision:7,target:"hired",reason:"Employer confirmed hire",op:randomUUID()};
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
    expect(await f.exec({action:"assign_lead",id:"lead",revision:2,assignee:"manager"})).toEqual({kind:"saved"});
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
      expect(await f.exec({action:"submission_stage",id:sub,revision:6,target:"offer",reason:"Offer recorded"},recruiter,config,now+7200000)).toEqual({kind:"saved"});
    }
    const results=await Promise.all([a,b].map(id=>f.exec({action:"submission_stage",id,revision:7,target:"hired",reason:"Hiring confirmed"},recruiter,config,now+7200000)));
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

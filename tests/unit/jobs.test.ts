import {randomUUID} from "node:crypto";
import {describe,it,expect,vi} from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("@/server/auth/session",()=>({currentStaff:vi.fn()}));
import {fixture,manager,recruiter,now,date} from "../helpers/recruitment-fixture";
import {jobCommandSchema,parseJobFilters} from "@/domains/jobs/contracts";
import {jobRow} from "@/domains/jobs/rows";
import {liveJob,effectiveJobStatus} from "@/domains/jobs/policy";
import {executeJobCommand} from "@/server/jobs/commands";
import {listPublished,readPublished} from "@/server/jobs/public";
import {submitJobApplication} from "@/server/jobs/apply";
import {professionalIntake} from "@/domains/intake/schemas";
import {stableRowId} from "@/domains/intake/plan";
import {JobData} from "@/server/jobs/data";
import type {JobsConfig} from "@/config/jobs-env";
import type {StaffIdentity} from "@/domains/identity/staff";
const expiry=now+86400000;
const config={AEC_JOBS_ENABLED:"true",AEC_JOBS_STAGING_VERIFIED:"true",AEC_PUBLIC_JOBS_ENABLED:"true",AEC_JOB_APPLICATIONS_ENABLED:"true",AEC_JOB_HMAC_SECRET:"synthetic-jobs-secret".repeat(3),teamId:"team",APP_BASE_URL:"https://guild.example.invalid",publicEnabled:true} satisfies JobsConfig;
const publisher:StaffIdentity={...manager,userId:"publisher",roles:["publisher"]};
const fields={publicTitle:"BIM Coordinator",city:"Pune",mode:"hybrid",employmentType:"permanent",expMinMonths:12,expMaxMonths:36,publicDescription:"Coordinate project models with multidisciplinary design teams.",expiresAt:new Date(expiry).toISOString()};
const payload=()=>professionalIntake.parse({fullName:"Synthetic Applicant",email:"synthetic@example.invalid",phone:"+919999999999",city:"Pune",discipline:"bim",consent:true,policyVersion:"test",idempotencyKey:randomUUID(),experienceMonths:18,availability:"available_now"});
const intakeSecret="synthetic-intake-secret".repeat(3);
async function setup(){
  const f=fixture(),req=await f.mandate(),id=stableRowId("job:team:"+req);
  const exec=(c:Record<string,unknown>,actor=manager,time=now)=>executeJobCommand(f.db,actor,config,jobCommandSchema.parse({op:randomUUID(),...c}),time);
  const read=()=>jobRow.parse(f.get("jobs",id));
  const draft=async()=>expect(await exec({action:"create_job",id:req,revision:f.get("hiring_requirements",req)!.revision,...fields},recruiter)).toEqual({kind:"saved"});
  const approve=async()=>{await draft();expect(await exec({action:"request_review",id,revision:1},recruiter)).toEqual({kind:"saved"});expect(await exec({action:"approve_job",id,revision:2,attested:true})).toEqual({kind:"saved"});};
  const publish=async()=>{await approve();expect(await exec({action:"publish_job",id,revision:3,attested:true},publisher)).toEqual({kind:"saved"});};
  const apply=(p=payload(),slug=read().slug,clock=()=>now)=>submitJobApplication(f.db,config,p,slug,intakeSecret,false,clock);
  const rows=(table:string)=>[...f.committed].filter(([key])=>key.startsWith(table+":")).map(([,row])=>row);
  return {...f,req,id,exec,read,draft,approve,publish,apply,rows};
}
describe("Phase 4 job lifecycle and access",()=>{
  it("rejects injected attributes, range inversion and invalid filters",()=>{
    const cmd={action:"create_job",op:randomUUID(),id:"req",revision:1,...fields};
    expect(jobCommandSchema.safeParse({...cmd,teamId:"other"}).success).toBe(false);
    expect(jobCommandSchema.safeParse({...cmd,expMinMonths:99}).success).toBe(false);
    expect(parseJobFilters({page:"0"})).toBeNull();
    expect(parseJobFilters({experience:"18",city:"Pune"})).toMatchObject({experience:18,page:1});
  });
  it("enforces assigned recruiter, distinct reviewer/publisher and exact copy",async()=>{
    const f=await setup(),c={action:"create_job",id:f.req,revision:f.get("hiring_requirements",f.req)!.revision,...fields};
    expect(await f.exec(c,publisher)).toEqual({kind:"denied"});
    expect(await f.exec(c,{...recruiter,userId:"other"})).toEqual({kind:"denied"});
    expect(await f.exec({...c,publicDescription:"Contact the employer at private@example.invalid directly."},recruiter)).toEqual({kind:"invalid"});
    await f.approve();
    expect(await f.exec({action:"publish_job",id:f.id,revision:3,attested:true},manager)).toEqual({kind:"denied"});
    expect(await f.exec({action:"publish_job",id:f.id,revision:3,attested:true},{...manager,roles:["manager","publisher"]})).toEqual({kind:"blocked"});
    f.set("jobs",f.id,{...f.read(),publicTitle:"Tampered title"});
    expect(await f.exec({action:"publish_job",id:f.id,revision:3,attested:true},publisher)).toEqual({kind:"blocked"});
  });
  it("never reveals draft, unapproved, expired, full, withdrawn or tampered listings",async()=>{
    const f=await setup();await f.approve();const slug=f.read().slug;
    expect(await readPublished(f.db,config,slug,now)).toBeNull();
    expect(await f.exec({action:"publish_job",id:f.id,revision:3,attested:true},publisher)).toEqual({kind:"saved"});
    const live=await readPublished(f.db,config,slug,now);
    expect(live).toMatchObject({title:fields.publicTitle,slug,city:"Pune"});
    for(const field of ["teamId","ownerId","requirementId","createdBy","approvedBy","approvalDigest","publishedBy","employerDisplay"])expect(live).not.toHaveProperty(field);
    expect(JSON.stringify(live)).not.toContain("example.invalid");
    expect((await listPublished(f.db,config,{page:1,city:"pune",experience:18,mode:"hybrid"},now)).rows).toHaveLength(1);
    expect((await listPublished(f.db,config,{page:1,city:"Mumbai"},now)).rows).toHaveLength(0);
    expect(effectiveJobStatus(f.read(),expiry)).toBe("expired");
    expect(await readPublished(f.db,config,slug,expiry)).toBeNull();
    const parent=f.get("hiring_requirements",f.req)!;
    f.set("hiring_requirements",f.req,{...parent,filledCount:1});expect(await readPublished(f.db,config,slug,now)).toBeNull();
    f.set("hiring_requirements",f.req,parent);
    const approved=f.read();f.set("jobs",f.id,{...approved,approvedBy:"someone-else"});expect(liveJob(f.read(),now,config.AEC_JOB_HMAC_SECRET)).toBe(false);f.set("jobs",f.id,{...approved,publicDescription:"Unapproved altered description that must never be public."});expect(liveJob(f.read(),now,config.AEC_JOB_HMAC_SECRET)).toBe(false);
    f.set("jobs",f.id,approved);
    f.set("consent_records","withdraw", {...f.get("consent_records","grant-lead"),$id:"withdraw",eventOf:"grant-lead",status:"withdrawn",withdrawnAt:date});
    expect(await readPublished(f.db,config,slug,now)).toBeNull();
  });
  it("close and relist need fresh approval, version conflicts and idempotent receipts",async()=>{
    const f=await setup();await f.publish();const close={action:"close_job",id:f.id,revision:4,reason:"Hiring paused",op:randomUUID()};
    expect(await f.exec(close,publisher)).toEqual({kind:"saved"});expect(await f.exec(close,publisher)).toEqual({kind:"replayed"});
    expect(await f.exec({...close,op:randomUUID()},publisher)).toEqual({kind:"conflict"});
    expect(await f.exec({action:"reopen_job",id:f.id,revision:5,reason:"Hiring resumed",expiresAt:new Date(expiry+10000).toISOString()},manager)).toEqual({kind:"saved"});
    expect(f.read()).toMatchObject({status:"draft",approvalDigest:null,publishedAt:null});expect(await readPublished(f.db,config,f.read().slug,now)).toBeNull();
  });
});
describe("Phase 4 application transactions and ATS",()=>{
  it("creates scoped candidate, receipt, grants, outbox, and application atomically; retries after close",async()=>{
    const f=await setup();await f.publish();const p=payload(),result=await f.apply(p);
    expect(result.kind).toBe("created");
    const a=f.rows("job_applications")[0];expect(a).toMatchObject({jobId:f.id,ownerId:"recruiter",status:"received",revision:1});
    expect(f.get("intake_submissions",String(a.intakeSubmissionId))).toMatchObject({linkedJobId:f.id,createdProfessionalId:a.professionalId});
    expect(f.get("professionals",String(a.professionalId))).toMatchObject({profileSource:"job_application",ownerId:"recruiter"});
    expect(f.rows("notification_outbox")).toHaveLength(2);
    expect(f.get("hiring_requirements",f.req)?.filledCount).toBe(0);
    expect(await f.apply(p,"another-slug")).toEqual({kind:"conflict"});
    await f.exec({action:"close_job",id:f.id,revision:4,reason:"Closed"},publisher);
    expect((await f.apply(p)).kind).toBe("replayed");
    expect(await f.apply()).toEqual({kind:"unavailable"});expect(f.rows("job_applications")).toHaveLength(1);
  });
  it("rejects expired and rolls back partial or deadline-crossing application",async()=>{
    const f=await setup();await f.publish();
    expect(await f.apply(payload(),f.read().slug,()=>expiry)).toEqual({kind:"unavailable"});
    let step=0;expect(await f.apply(payload(),f.read().slug,()=>step++?expiry:now)).toEqual({kind:"unavailable"});
    f.state.failOn="job_applications";await expect(f.apply()).rejects.toThrow();
    expect(f.rows("job_applications")).toHaveLength(0);expect(f.rows("intake_submissions")).toHaveLength(0);expect(f.rows("notification_outbox")).toHaveLength(0);expect(f.read().applicationRevision).toBe(0);
  });
  it("rejects a transaction if close commits before application",async()=>{
    const f=await setup();await f.publish();
    const original=f.tables.updateTransaction.getMockImplementation()!;
    let intercepted=false;
    f.tables.updateTransaction.mockImplementation(async p=>{
      if(p.commit&&!intercepted){intercepted=true;f.set("jobs",f.id,{...f.read(),status:"closed",closedAt:date,revision:5});}
      return original(p);
    });
    await expect(f.apply()).rejects.toThrow();expect(f.rows("job_applications")).toHaveLength(0);
  });
  it("limits application review to scoped recruiting roles and creates ATS only after activation",async()=>{
    const f=await setup();await f.publish();await f.apply();const a=f.rows("job_applications")[0],cid=String(a.professionalId),id=a.$id;
    await expect(new JobData(f.db,"team").application(publisher,id)).rejects.toThrow();
    expect(await f.exec({action:"review_application",id,revision:1,target:"reviewed",reason:"Reviewed"},publisher)).toEqual({kind:"denied"});
    expect(await f.exec({action:"review_application",id,revision:1,target:"reviewed",reason:"Reviewed"},recruiter)).toEqual({kind:"saved"});
    const convert={action:"convert_application",id,revision:2,candidateRevision:f.get("professionals",a.professionalId as string)!.revision,attested:true,op:randomUUID()};
    expect(await f.exec(convert,recruiter)).toEqual({kind:"blocked"});
    f.set("professionals",cid,{...f.get("professionals",cid),status:"active"});
    expect(await f.exec(convert,recruiter)).toEqual({kind:"saved"});
    expect(await f.exec(convert,recruiter)).toEqual({kind:"replayed"});
    const sub=stableRowId("submission:"+f.req+":"+cid);
    expect(f.get("candidate_submissions",sub)).toMatchObject({stage:"sourced",professionalId:cid,requirementId:f.req});
    expect(f.get("job_applications",id)).toMatchObject({status:"progressing",convertedSubmissionId:sub});
    expect(f.rows("candidate_submissions")).toHaveLength(1);expect(f.get("hiring_requirements",f.req)?.filledCount).toBe(0);
    const grant=f.rows("consent_records").find(r=>r.subjectId===cid)!;
    f.set("consent_records","withdraw-app",{...grant,$id:"withdraw-app",eventOf:grant.$id,status:"withdrawn",withdrawnAt:date});
    await expect(new JobData(f.db,"team").application(manager,id)).rejects.toThrow();
  });
});


it("rolls back application review if processing consent changes during the transaction",async()=>{
  const f=await setup();await f.publish();await f.apply();
  const a=f.rows("job_applications")[0],cid=String(a.professionalId),grant=f.rows("consent_records").find(r=>r.subjectId===cid)!;
  const commit=f.tables.updateTransaction.getMockImplementation()!;
  let once=false;
  f.tables.updateTransaction.mockImplementation(async p=>{
    if(p.commit&&!once){
      once=true;
      const candidate=f.get("professionals",cid)!;
      f.set("professionals",cid,{...candidate,revision:Number(candidate.revision??1)+1});
      f.set("consent_records","race-withdrawal-job",{...grant,$id:"race-withdrawal-job",eventOf:grant.$id,status:"withdrawn",withdrawnAt:date});
    }
    return commit(p);
  });
  expect(await f.exec({action:"review_application",id:a.$id,revision:1,target:"reviewed",reason:"Reviewed"},recruiter)).toEqual({kind:"conflict"});
  expect(f.get("job_applications",a.$id)?.status).toBe("received");
});

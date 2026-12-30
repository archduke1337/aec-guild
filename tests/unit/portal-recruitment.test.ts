import {describe,it,expect,vi} from "vitest";
import {randomUUID} from "node:crypto";
vi.mock("server-only",()=>({}));
vi.mock("@/server/auth/session",()=>({currentStaff:vi.fn()}));
import {fixture,manager,recruiter,now,date} from "../helpers/recruitment-fixture";
import {portalCandidate,portalHistory,submitAccountIntake,submitAccountApplication} from "@/server/portals/recruitment";
import type {PortalIdentity} from "@/server/portals/session";
import {professionalIntake,employerIntake} from "@/domains/intake/schemas";
import {portalProfessionalId,stableRowId} from "@/domains/intake/plan";
import {getPortalIntakeConfig,getPortalApplicationConfig,getPortalReadConfig} from "@/config/portal-env";
import {getIntakeConfig} from "@/config/intake-env";
import {releaseStatus} from "@/config/release-status";
import {workspaceModules} from "@/config/workspace-modules";
import {readRuntimeConfig} from "@/config/appwrite-env";
import {rateWindow} from "@/server/security/login-rate";
import {jobCommandSchema} from "@/domains/jobs/contracts";
import {executeJobCommand} from "@/server/jobs/commands";
import {JobData} from "@/server/jobs/data";
import {Data} from "@/server/recruitment/data";
import {jobRow} from "@/domains/jobs/rows";
const env={
  APPWRITE_ENDPOINT:"https://provider.example.invalid/v1",APPWRITE_PROJECT_ID:"project",APPWRITE_STAFF_TEAM_ID:"team",
  APPWRITE_API_KEY:"synthetic-key",APP_BASE_URL:"https://guild.example.invalid",APPWRITE_REQUIRE_MFA:"false",
  AEC_INTAKE_ENABLED:"true",AEC_INTAKE_STAGING_VERIFIED:"true",AEC_CONSENT_APPROVED:"true",AEC_OUTBOX_VERIFIED:"true",
  AEC_CONSENT_POLICY_VERSION:"test",AEC_CONSENT_POLICY_URL:"https://guild.example.invalid/privacy",AEC_INTAKE_HMAC_SECRET:"intake".repeat(8),
  TURNSTILE_SITE_KEY:"synthetic-site",TURNSTILE_SECRET_KEY:"synthetic-secret",
  AEC_RECRUITMENT_ENABLED:"true",AEC_RECRUITMENT_STAGING_VERIFIED:"true",AEC_RECRUITMENT_HMAC_SECRET:"recruitment".repeat(8),
  AEC_JOBS_ENABLED:"true",AEC_JOBS_STAGING_VERIFIED:"true",AEC_JOB_HMAC_SECRET:"jobs".repeat(12),AEC_PUBLIC_JOBS_ENABLED:"true",AEC_JOB_APPLICATIONS_ENABLED:"true",
  AEC_PORTAL_RECRUITMENT_ENABLED:"true",AEC_PORTAL_RECRUITMENT_STAGING_VERIFIED:"true",
};
const config=getPortalApplicationConfig(env)!;
const secret=env.AEC_INTAKE_HMAC_SECRET,team="team";
const user=(userId:string,kind:"candidate"|"employer"="candidate"):PortalIdentity=>({userId,email:userId+"@example.invalid",emailVerified:false,profile:{$id:userId,authUserId:userId,kind,displayName:"Synthetic"}});
const candidate=user("candidate-account"),employer=user("employer-account","employer");
const p=(email=candidate.email)=>({kind:"professional" as const,payload:professionalIntake.parse({email,phone:"+919999999999",city:"Pune",discipline:"bim",consent:true,policyVersion:"test",idempotencyKey:randomUUID(),fullName:"Synthetic Candidate",experienceMonths:12,availability:"available_now"})});
const e=(email=employer.email)=>({kind:"employer" as const,payload:employerIntake.parse({email,phone:"+919999999999",city:"Pune",discipline:"bim",consent:true,policyVersion:"test",idempotencyKey:randomUUID(),companyName:"Synthetic Studio",contactName:"Synthetic Employer",roleTitle:"BIM coordinator",openings:1,urgency:"flexible"})});
const rows=(f:ReturnType<typeof fixture>,table:string)=>[...f.committed].filter(([key])=>key.startsWith(table+":")).map(([,row])=>row);
async function published(){
  const f=fixture(),req=await f.mandate(),jobId=stableRowId("job:team:"+req);
  const cmd=(c:Record<string,unknown>,actor=manager)=>executeJobCommand(f.db,actor,config.jobs,jobCommandSchema.parse({op:randomUUID(),...c}),now);
  expect(await cmd({action:"create_job",id:req,revision:f.get("hiring_requirements",req)!.revision,publicTitle:"Synthetic BIM role",city:"Pune",mode:"hybrid",employmentType:"permanent",expMinMonths:0,expMaxMonths:60,publicDescription:"Coordinate multidisciplinary projects and review building models.",expiresAt:new Date(now+86400000).toISOString()},recruiter)).toEqual({kind:"saved"});
  expect(await cmd({action:"request_review",id:jobId,revision:1},recruiter)).toEqual({kind:"saved"});
  expect(await cmd({action:"approve_job",id:jobId,revision:2,attested:true})).toEqual({kind:"saved"});
  expect(await cmd({action:"publish_job",id:jobId,revision:3,attested:true},{...manager,userId:"publisher",roles:["publisher"]})).toEqual({kind:"saved"});
  return {...f,req,jobId,slug:jobRow.parse(f.get("jobs",jobId)).slug,cmd};
}
describe("Phase 8 release gates and configuration",()=>{
  it("readiness is non-secret and workspace navigation respects role boundaries",()=>{
    const status=releaseStatus(env);
    expect(status.find(r=>r.name==="Account-linked recruitment")?.enabled).toBe(true);
    expect(releaseStatus({...env,AEC_PORTAL_RECRUITMENT_ENABLED:"false"}).find(r=>r.name==="Account-linked recruitment")?.enabled).toBe(false);
    expect(JSON.stringify(status)).not.toContain(secret);
    const modules=(actor:typeof manager)=>workspaceModules(actor,env).map(m=>m.path);
    expect(modules({...manager,roles:["owner"]})).toContain("system");
    expect(modules(manager)).not.toContain("system");
    expect(modules(recruiter)).not.toContain("privacy");
    expect(modules({...manager,roles:["finance"]})).toEqual([]);
  });
  it("does not open new paths without migration/staging, consent and existing feature gates",()=>{
    expect(config).not.toBeNull();
    expect(getPortalIntakeConfig({...env,AEC_PORTAL_RECRUITMENT_ENABLED:"false"})).toBeNull();
    expect(getPortalReadConfig({...env,AEC_PORTAL_RECRUITMENT_STAGING_VERIFIED:"false"})).toBeNull();
    expect(getPortalIntakeConfig({...env,AEC_CONSENT_APPROVED:"false"})).toBeNull();
    expect(getPortalApplicationConfig({...env,AEC_JOB_APPLICATIONS_ENABLED:"false"})).toBeNull();
    expect(getPortalReadConfig({...env,AEC_PORTAL_RECRUITMENT_ENABLED:"false"})).not.toBeNull();
  });
  it("rejects conflicting legacy keys before normalization and isolates public rate buckets",()=>{
    const conflict={...env,APPWRITE_AUTH_API_KEY:"different"};
    expect(getIntakeConfig(conflict)).toBeNull();
    expect(()=>readRuntimeConfig(conflict)).toThrow(/conflicting service credentials/);
    expect(rateWindow(secret,"global","",1000,"portal_login").rowId).not.toBe(rateWindow(secret,"global","",1000,"login").rowId);
    expect(rateWindow(secret,"account","same@example.invalid",1000,"portal_login").rowId).not.toBe(rateWindow(secret,"account","same@example.invalid",1000,"login").rowId);
  });
});
describe("UID-bound enrollment and employer requests",()=>{
  it("creates one canonical candidate with a real receipt and consent, no email claim",async()=>{
    const f=fixture(),first=p(),result=await submitAccountIntake(f.db,candidate,first,team,secret);
    expect(result.kind).toBe("created");
    const id=portalProfessionalId(team,candidate.userId);
    expect(f.get("professionals",id)).toMatchObject({portalUserId:candidate.userId,profileSource:"portal_intake",status:"new"});
    expect((await submitAccountIntake(f.db,candidate,{...first,payload:{...first.payload,idempotencyKey:randomUUID()}},team,secret)).kind).toBe("replayed");
    expect((await submitAccountIntake(f.db,candidate,{...first,payload:{...first.payload,fullName:"Changed"}},team,secret)).kind).toBe("conflict");
    expect(rows(f,"professionals").filter(r=>r.portalUserId===candidate.userId)).toHaveLength(1);
    expect(await submitAccountIntake(f.db,user("other"),first,team,secret)).toEqual({kind:"denied"});
    expect(await submitAccountIntake(f.db,employer,first,team,secret)).toEqual({kind:"denied"});
    expect(await portalCandidate(f.db,user("other"),team)).toBeNull();
    expect(await portalCandidate(f.db,candidate,"other-team")).toBeNull();
    expect((await portalHistory(f.db,candidate,team)).rows).toMatchObject([{title:"Recruitment profile",status:"new"}]);
  });
  it("employer requests remain separate and only the submitting account sees them",async()=>{
    const f=fixture(),first=e(),next=e();
    expect((await submitAccountIntake(f.db,employer,first,team,secret)).kind).toBe("created");
    expect((await submitAccountIntake(f.db,employer,first,team,secret)).kind).toBe("replayed");
    expect((await submitAccountIntake(f.db,employer,next,team,secret)).kind).toBe("created");
    expect(rows(f,"employer_leads").filter(r=>r.portalUserId===employer.userId)).toHaveLength(2);
    expect((await portalHistory(f.db,employer,team)).rows).toHaveLength(2);
    expect((await portalHistory(f.db,user("other","employer"),team)).rows).toEqual([]);
    const foreign=rows(f,"intake_submissions")[0].$id;
    expect((await portalHistory(f.db,user("other","employer"),team,foreign)).rows).toEqual([]);
    expect(f.tables.listRows.mock.calls.at(-1)?.[0].queries?.join("")).not.toContain("cursorAfter");
    // Even a provider result that violates the query scope cannot disclose another UID.
    const original=f.tables.listRows.getMockImplementation()!;
    f.tables.listRows.mockImplementation(async q=>q.tableId==="intake_submissions"?{rows:rows(f,"intake_submissions"),total:2}:original(q));
    expect((await portalHistory(f.db,user("other","employer"),team)).rows).toEqual([]);
  });
  it("rolls back candidate registration if one linked write fails",async()=>{
    const f=fixture();f.state.failOn="consent_records";
    await expect(submitAccountIntake(f.db,candidate,p(),team,secret)).rejects.toThrow();
    expect(await portalCandidate(f.db,candidate,team)).toBeNull();
    expect((await portalHistory(f.db,candidate,team)).rows).toEqual([]);
  });
});
describe("Account application and ATS scope",()=>{
  it("reuses the canonical candidate, is idempotent, and permits only linked job recruiters to see projection",async()=>{
    const f=await published();
    expect((await submitAccountIntake(f.db,candidate,p(),team,secret)).kind).toBe("created");
    const id=portalProfessionalId(team,candidate.userId),before=rows(f,"consent_records").length;
    f.set("professionals",id,{...f.get("professionals",id),ownerId:"different-recruiter",status:"active",revision:1});
    expect((await submitAccountApplication(f.db,candidate,config,f.slug,()=>now)).kind).toBe("created");
    expect((await submitAccountApplication(f.db,candidate,config,f.slug,()=>now)).kind).toBe("replayed");
    expect(rows(f,"professionals").filter(r=>r.portalUserId===candidate.userId)).toHaveLength(1);
    expect(rows(f,"consent_records")).toHaveLength(before);
    const apps=rows(f,"job_applications");
    expect(apps).toHaveLength(1);expect(apps[0]).toMatchObject({professionalId:id,ownerId:"recruiter"});
    await expect(new Data(f.db,recruiter).candidate(id)).rejects.toThrow();
    expect((await new JobData(f.db,team).application(recruiter,apps[0].$id)).candidate.$id).toBe(id);
    await expect(new JobData(f.db,team).application({...recruiter,userId:"unassigned"},apps[0].$id)).rejects.toThrow();
    expect((await f.cmd({action:"review_application",id:apps[0].$id,revision:1,target:"reviewed",reason:"Reviewed application"},recruiter)).kind).toBe("saved");
    const revision=f.get("professionals",id)!.revision;
    expect((await f.cmd({action:"convert_application",id:apps[0].$id,revision:2,candidateRevision:revision,attested:true},recruiter)).kind).toBe("saved");
    const sub=stableRowId("submission:"+f.req+":"+id);
    expect((await new Data(f.db,recruiter).submission(sub)).candidate.$id).toBe(id);
    expect((await portalHistory(f.db,candidate,team)).rows).toEqual(expect.arrayContaining([expect.objectContaining({title:"Synthetic BIM role",status:"sourced"})]));
    expect((await portalHistory(f.db,user("other"),team)).rows).toEqual([]);
  });
  it("denies absent onboarding, expired listing and withdrawn consent; rollback partial application",async()=>{
    const f=await published();
    expect((await submitAccountApplication(f.db,candidate,config,f.slug,()=>now)).kind).toBe("unavailable");
    await submitAccountIntake(f.db,candidate,p(),team,secret);
    expect((await submitAccountApplication(f.db,candidate,config,f.slug,()=>now+86400000)).kind).toBe("unavailable");
    f.state.failOn="job_applications";
    expect((await submitAccountApplication(f.db,candidate,config,f.slug,()=>now)).kind).toBe("unconfirmed");
    expect(rows(f,"job_applications")).toHaveLength(0);
    f.state.failOn="";
    const id=portalProfessionalId(team,candidate.userId),grant=rows(f,"consent_records").find(r=>r.subjectId===id)!;
    f.set("consent_records","withdrawal",{...grant,$id:"withdrawal",status:"withdrawn",eventOf:grant.$id,withdrawnAt:date});
    expect((await submitAccountApplication(f.db,candidate,config,f.slug,()=>now)).kind).toBe("unavailable");
    expect(rows(f,"job_applications")).toHaveLength(0);
  });
});

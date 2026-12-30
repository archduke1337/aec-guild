import "server-only";
import { Query } from "node-appwrite";
import { z } from "zod";
import type { StaffIdentity } from "@/domains/identity/staff";
import { appwriteId as id } from "@/domains/identity/staff";
import { jobRow,applicationRow,type Job } from "@/domains/jobs/rows";
import { liveJob } from "@/domains/jobs/policy";
import { requirementRow } from "@/domains/recruitment/rows";
import { getJobsConfig,type JobsConfig } from "@/config/jobs-env";
import { currentStaff } from "@/server/auth/session";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { authorize,type Action } from "@/server/authorization/policy";
import { readGrant } from "@/server/governance/consent-store";
import { Data,check,Rejected,type DB } from "@/server/recruitment/data";
import { stableRowId } from "@/domains/intake/plan";
import { providerCode } from "@/server/auth/resolve";

const leadLink=z.object({$id:id,teamId:id,ownerId:id,status:z.literal("converted"),organizationId:id,convertedRequirementId:id,revision:z.number().int().min(1).max(2147483647)});
const orgLink=z.object({$id:id,teamId:id,ownerId:id,legitimacyStatus:z.enum(["pending","approved"]),reviewRef:z.string().nullish(),reviewedAt:z.iso.datetime({offset:true}).nullish()});
const receiptLink=z.object({$id:id,teamId:id,kind:z.literal("professional"),createdProfessionalId:id,linkedJobId:id,portalUserId:id.nullish(),status:z.enum(["received","pending_review"])});
export const jobPermission=(actor:StaffIdentity,action:Action,row:{teamId:string;ownerId?:string|null})=>row.teamId===actor.teamId&&authorize(actor,action,{confirmedTeamAccess:true,assignedTo:row.ownerId??undefined,jobApproved:true});
export async function jobsActor(){
  const config=getJobsConfig(process.env);
  if(!config)return null;
  const session=await currentStaff();
  if(session.status!=="authenticated"||session.actor.teamId!==config.teamId||!session.actor.roles.some(r=>["manager","recruiter","publisher"].includes(r)))return null;
  return {config,actor:session.actor,db:createRuntimeClient()};
}
export class JobData{
  constructor(readonly db:DB,readonly teamId:string,readonly tx?:string){}
  params(){return this.tx?{transactionId:this.tx}:{};}
  async get<T extends {$id:string;teamId:string}>(tableId:string,rowId:string,schema:z.ZodType<T>,fields?:string[]){
    check(id.safeParse(rowId).success);
    let raw;try{raw=await this.db.tables.getRow({databaseId:this.db.databaseId,tableId,rowId,...(fields?{queries:[Query.select(fields)]}:{}),...this.params()});}
    catch(error){if(providerCode(error)===404)throw new Rejected("denied");throw error;}
    const parsed=schema.safeParse(raw);check(parsed.success&&parsed.data.$id===rowId&&parsed.data.teamId===this.teamId);return parsed.data;
  }
  async job(id:string){return this.get("jobs",id,jobRow);}
  async slug(slug:string){
    const result=await this.db.tables.listRows({databaseId:this.db.databaseId,tableId:"jobs",queries:[Query.equal("teamId",this.teamId),Query.equal("slug",slug),Query.limit(2)],total:true,ttl:0,...this.params()});
    check(result.total===1&&result.rows.length===1);
    const parsed=jobRow.safeParse(result.rows[0]);
    check(parsed.success&&parsed.data.slug===slug&&parsed.data.teamId===this.teamId);return parsed.data;
  }
  /** Separate purpose-limited parent check; no publisher/guest role impersonation. */
  async parent(requirementId:string){
    const row=await this.get("hiring_requirements",requirementId,requirementRow);
    const [lead,org]=await Promise.all([
      this.get("employer_leads",row.employerLeadId,leadLink,["$id","teamId","ownerId","status","organizationId","convertedRequirementId","revision"]),
      this.get("organizations",row.organizationId,orgLink,["$id","teamId","ownerId","legitimacyStatus","reviewRef","reviewedAt"]),
    ]);
    check(lead.convertedRequirementId===row.$id&&lead.organizationId===org.$id&&lead.ownerId===row.ownerId&&org.ownerId===row.ownerId);
    check(await readGrant(this.db,{teamId:this.teamId,subjectType:"employer_lead",subjectId:lead.$id,purpose:"hiring_request_processing"},this.tx),"blocked");
    return {row,lead,org};
  }
  async jobParent(job:Job,requireActive=false){
    const parent=await this.parent(job.requirementId);
    check(parent.row.ownerId===job.ownerId&&parent.row.disciplineId===job.disciplineId);
    if(requireActive)this.assertActive(parent);
    return parent;
  }
  assertActive(parent:Awaited<ReturnType<JobData["parent"]>>){
    check(parent.row.status==="active"&&parent.row.filledCount<parent.row.openings&&!!parent.row.agreementRef&&!!parent.row.activatedAt&&parent.org.legitimacyStatus==="approved"&&!!parent.org.reviewRef&&!!parent.org.reviewedAt,"blocked");
  }
  async live(job:Job,config:JobsConfig,now:number){
    check(config.publicEnabled&&liveJob(job,now,config.AEC_JOB_HMAC_SECRET),"blocked");
    return this.jobParent(job,true);
  }
  async staffJob(actor:StaffIdentity,id:string){
    const job=await this.job(id);check(jobPermission(actor,"job.read",job));
    const parent=await this.jobParent(job);
    return {job,parent};
  }
  async application(actor:StaffIdentity,applicationId:string){
    const application=await this.get("job_applications",applicationId,applicationRow);
    check(jobPermission(actor,"application.read",application));
    const job=await this.job(application.jobId);
    check(job.ownerId===application.ownerId&&jobPermission(actor,"application.read",job));
    const parent=await this.jobParent(job);
    const data=new Data(this.db,actor,this.tx);
    const receipt=await this.get("intake_submissions",application.intakeSubmissionId,receiptLink);
    check(receipt.createdProfessionalId===application.professionalId&&receipt.linkedJobId===job.$id&&application.$id===stableRowId("application:"+receipt.$id));
    const candidate=await data.candidateForWorkflow(application.professionalId,application);
    check((receipt.portalUserId??null)===(candidate.portalUserId??null));
    let submission=null;
    if(application.convertedSubmissionId){
      const s=await data.submission(application.convertedSubmissionId);
      check(s.requirement.$id===job.requirementId&&s.candidate.$id===candidate.$id&&application.status==="progressing");
      submission=s.row;
    }else check(application.status!=="progressing");
    return {application,job,parent,candidate,submission};
  }
  async patch(tableId:string,rowId:string,data:Record<string,unknown>){
    if(!this.tx)throw Error("Mutation outside transaction");
    await this.db.tables.updateRow({databaseId:this.db.databaseId,tableId,rowId,data,permissions:[],...this.params()});
  }
  async create(tableId:string,rowId:string,data:Record<string,unknown>){
    if(!this.tx)throw Error("Mutation outside transaction");
    await this.db.tables.createRow({databaseId:this.db.databaseId,tableId,rowId,data,permissions:[],...this.params()});
  }
}
export async function conceal<T>(fn:()=>Promise<T>){try{return await fn();}catch(e){if(e instanceof Rejected)return null;throw e;}}

import "server-only";
import { Query } from "node-appwrite";
import { jobRow,applicationRow } from "@/domains/jobs/rows";
import { approved,effectiveJobStatus,liveJob } from "@/domains/jobs/policy";
import { stableRowId } from "@/domains/intake/plan";
import { providerCode } from "@/server/auth/resolve";
import { audit } from "@/server/security/audit";
import { JobData,conceal,jobPermission,jobsActor } from "./data";
const pg=(value:number)=>Number.isInteger(value)&&value>0&&value<=100?value:1;
const size=12;
export async function listStaffJobs(page:number){
  const ctx=await jobsActor();if(!ctx)return null;
  const {actor,db}=ctx,data=new JobData(db,actor.teamId),p=pg(page),now=Date.now();
  const queries=[Query.equal("teamId",actor.teamId),Query.limit(size),Query.offset((p-1)*size),Query.orderDesc("$createdAt")];
  if(!actor.roles.some(r=>r==="manager"||r==="publisher"))queries.push(Query.equal("ownerId",actor.userId));
  const result=await db.tables.listRows({databaseId:db.databaseId,tableId:"jobs",queries,total:false,ttl:0});
  const rows=await Promise.all(result.rows.map(raw=>conceal(async()=>{
    const parsed=jobRow.safeParse(raw);if(!parsed.success)return null;
    const {job}=await data.staffJob(actor,parsed.data.$id);
    return {id:job.$id,title:job.publicTitle,city:job.city,status:effectiveJobStatus(job,now),expiresAt:job.expiresAt};
  })));
  await audit({actorId:actor.userId,action:"jobs.read",resourceType:"job",outcome:"allowed"});
  return {rows:rows.filter(row=>row!==null),page:p,hasNext:result.rows.length===size&&p<100};
}
export async function mandateJobControls(requirementId:string){
  const ctx=await jobsActor();if(!ctx)return null;
  const {actor,db}=ctx,data=new JobData(db,actor.teamId);
  return conceal(async()=>{
    const parent=await data.parent(requirementId);
    if(!jobPermission(actor,"job.draft",parent.row))return null;
    const jobId=stableRowId("job:"+actor.teamId+":"+requirementId);
    try{
      const raw=await db.tables.getRow({databaseId:db.databaseId,tableId:"jobs",rowId:jobId});
      const job=jobRow.parse(raw);
      if(job.$id!==jobId||job.teamId!==actor.teamId||job.requirementId!==requirementId||job.ownerId!==parent.row.ownerId)return null;
      return {jobId,canCreate:false,revision:parent.row.revision};
    }catch(e){if(providerCode(e)!==404)throw e;}
    data.assertActive(parent);
    return {jobId:null,canCreate:true,revision:parent.row.revision};
  });
}
export async function getStaffJob(id:string,page:number){
  const ctx=await jobsActor();if(!ctx)return null;
  const {actor,db,config}=ctx,data=new JobData(db,actor.teamId);
  return conceal(async()=>{
    const {job,parent}=await data.staffJob(actor,id),now=Date.now(),p=pg(page);
    const canReviewApplications=jobPermission(actor,"application.read",job);
    let applications:{id:string;name:string;status:string;appliedAt:string;atsStage:string|null}[]=[],hasNext=false;
    if(canReviewApplications){
      const queries=[Query.equal("teamId",actor.teamId),Query.equal("jobId",id),Query.limit(size),Query.offset((p-1)*size),Query.orderDesc("appliedAt")];
      if(!actor.roles.includes("manager"))queries.push(Query.equal("ownerId",actor.userId));
      const result=await db.tables.listRows({databaseId:db.databaseId,tableId:"job_applications",queries,total:false,ttl:0});
      const rows=await Promise.all(result.rows.map(raw=>conceal(async()=>{
        const parsed=applicationRow.safeParse(raw);if(!parsed.success||parsed.data.jobId!==id)return null;
        const a=await data.application(actor,parsed.data.$id);
        if(a.job.$id!==id)return null;
        return {id:a.application.$id,name:a.candidate.fullName,status:a.application.status,appliedAt:a.application.appliedAt,atsStage:a.submission?.stage??null};
      })));
      applications=rows.filter(row=>row!==null);hasNext=result.rows.length===size&&p<100;
    }
    const publicVisible=liveJob(job,now,config.AEC_JOB_HMAC_SECRET)&&Boolean(await conceal(async()=>{data.assertActive(parent);return config.publicEnabled;}));
    await audit({actorId:actor.userId,action:"jobs.read",resourceType:"job",resourceId:id,outcome:"allowed"});
    return {
      id,title:job.publicTitle,description:job.publicDescription,city:job.city,discipline:job.disciplineId,mode:job.mode,employmentType:job.employmentType,expMin:job.expMinMonths,expMax:job.expMaxMonths,expiresAt:job.expiresAt,slug:job.slug,revision:job.revision,status:effectiveJobStatus(job,now),storedStatus:job.status,approvalCurrent:approved(job,config.AEC_JOB_HMAC_SECRET),publicVisible,expiresFuture:Date.parse(job.expiresAt)>now,
      canDraft:jobPermission(actor,"job.draft",job),canApprove:jobPermission(actor,"job.approve",job),canPublish:jobPermission(actor,"job.publish",job)&&job.approvedBy!==actor.userId,canClose:jobPermission(actor,"job.close",job),canReviewApplications,requirementId:canReviewApplications?parent.row.$id:null,applications,page:p,hasNext,
    };
  });
}
export async function getStaffApplication(id:string,jobId:string){
  const ctx=await jobsActor();if(!ctx)return null;
  const {actor,db}=ctx,data=new JobData(db,actor.teamId);
  if(!actor.roles.some(r=>r==="manager"||r==="recruiter"))return null;
  return conceal(async()=>{
    const s=await data.application(actor,id);
    if(s.job.$id!==jobId)return null;
    await audit({actorId:actor.userId,action:"jobs.read",resourceType:"job_application",resourceId:id,outcome:"allowed"});
    return {id,jobId,title:s.job.publicTitle,name:s.candidate.fullName,candidateId:s.candidate.$id,candidateRevision:s.candidate.revision??1,candidateStatus:s.candidate.status,revision:s.application.revision,status:s.application.status,reason:s.application.reviewReason??null,appliedAt:s.application.appliedAt,manager:actor.roles.includes("manager"),submissionId:s.submission?.$id??null,atsStage:s.submission?.stage??null,canConvert:s.application.status==="reviewed"&&s.candidate.status==="active"&&Boolean(await conceal(async()=>{data.assertActive(s.parent);return true;}))};
  });
}

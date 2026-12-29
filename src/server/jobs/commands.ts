import "server-only";
import { createHmac,randomUUID } from "node:crypto";
import type { StaffIdentity } from "@/domains/identity/staff";
import type { JobCommand } from "@/domains/jobs/contracts";
import { normalizeCity } from "@/domains/jobs/contracts";
import { approved,approvalDigest,effectiveJobStatus } from "@/domains/jobs/policy";
import { jobRow } from "@/domains/jobs/rows";
import type { JobsConfig } from "@/config/jobs-env";
import { stableRowId } from "@/domains/intake/plan";
import { eventRow } from "@/domains/recruitment/rows";
import { validFuture,canonicalDate } from "@/domains/recruitment/contracts";
import { check,Data,Rejected,type DB } from "@/server/recruitment/data";
import { providerCode } from "@/server/auth/resolve";
import { JobData,jobPermission,jobsActor } from "./data";

type Result={kind:"saved"|"replayed"|"denied"|"conflict"|"invalid"|"blocked"|"unconfirmed"};
type Event={entityType:"job"|"job_application";entityId:string;fromState?:string;toState:string;reason?:string};
function version(row:{revision?:number|null},value:number){check((row.revision??1)===value&&value<2147483647,"conflict");}
const event=(entityType:Event["entityType"],entityId:string,toState:string,fromState?:string,reason?:string):Event=>({entityType,entityId,toState,...(fromState?{fromState}:{}),...(reason?{reason}:{})});
const clearance={approvedBy:null,approvedAt:null,approvalDigest:null,publishedBy:null,publishedAt:null,closedAt:null,closureReason:null};
function content(c:Extract<JobCommand,{action:"create_job"|"edit_job"}>,now:number){
  check(validFuture(c.expiresAt,now,90),"invalid");
  const normalizedCity=normalizeCity(c.city);check(normalizedCity.length<=120,"invalid");
  // Plain public copy; prevent common accidental contact/URL disclosure.
  const text=[c.publicTitle,c.city,c.publicDescription].join(" ");
  check(!/@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|https?:\/\/|<[^>]+>|(?:\d[\s()+-]*){10,}/i.test(text),"invalid");
  return {publicTitle:c.publicTitle,city:c.city,normalizedCity,mode:c.mode,employmentType:c.employmentType,expMinMonths:c.expMinMonths,expMaxMonths:c.expMaxMonths,publicDescription:c.publicDescription,expiresAt:canonicalDate(c.expiresAt)};
}
const requirePermission=(actor:StaffIdentity,action:Parameters<typeof jobPermission>[1],row:{teamId:string;ownerId?:string|null})=>check(jobPermission(actor,action,row));
async function lockRequirement(data:JobData,row:{revision:number;$id:string}){
  check(row.revision<2147483647,"conflict");await data.patch("hiring_requirements",row.$id,{revision:row.revision+1});
}
async function lockParent(data:JobData,parent:Awaited<ReturnType<JobData["parent"]>>){
  await lockRequirement(data,parent.row);
  check(parent.lead.revision<2147483647,"conflict");
  await data.patch("employer_leads",parent.lead.$id,{revision:parent.lead.revision+1});
}
export async function applyJobCommand(data:JobData,actor:StaffIdentity,config:JobsConfig,c:JobCommand,now:number):Promise<Event>{
  const date=new Date(now).toISOString(),next=c.revision+1,id=c.id;
  if(c.action==="create_job"){
    const parent=await data.parent(id);requirePermission(actor,"job.draft",parent.row);data.assertActive(parent);version(parent.row,c.revision);
    const fields=content(c,now),jobId=stableRowId("job:"+actor.teamId+":"+id);
    // One listing per mandate; immutable slug avoids collisions and stale duplicate listings.
    const prefix=fields.publicTitle.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,75).replace(/-+$/g,"")||"aec-role";
    const record={$id:jobId,teamId:actor.teamId,requirementId:id,ownerId:parent.row.ownerId,slug:prefix+"-"+jobId.slice(0,16),revision:1,applicationRevision:0,disciplineId:parent.row.disciplineId,createdBy:actor.userId,status:"draft",...fields};
    check(jobRow.safeParse(record).success,"invalid");const {$id,...row}=record;
    await data.create("jobs",$id,row);await lockParent(data,parent);
    return event("job",jobId,"draft");
  }
  if(c.action==="review_application"||c.action==="convert_application"){
    const s=await data.application(actor,id),a=s.application;requirePermission(actor,"application.update",a);version(a,c.revision);
    if(c.action==="review_application"){
      check(["received","reviewed"].includes(a.status)&&a.status!==c.target,"invalid");
      if(c.target==="withdrawn")check(actor.roles.includes("manager")&&c.attested===true,"denied");
      const v=s.candidate.revision??1;check(v<2147483647,"conflict");
      await data.patch("professionals",s.candidate.$id,{revision:v+1});
      await lockParent(data,s.parent);
      await data.patch("job_applications",id,{status:c.target,revision:next,reviewedBy:actor.userId,reviewedAt:date,reviewReason:c.reason});
      return event("job_application",id,c.target,a.status,c.reason);
    }
    check(a.status==="reviewed"&&s.candidate.status==="active"&&!!s.candidate.ownerId,"blocked");
    version(s.candidate,c.candidateRevision);data.assertActive(s.parent);
    const submissionId=stableRowId("submission:"+s.job.requirementId+":"+s.candidate.$id);
    let exists=false;
    try{await data.db.tables.getRow({databaseId:data.db.databaseId,tableId:"candidate_submissions",rowId:submissionId,...data.params()});exists=true;}
    catch(e){if(providerCode(e)!==404)throw e;}
    if(exists){
      const existing=await new Data(data.db,actor,data.tx).submission(submissionId);
      check(existing.row.professionalId===s.candidate.$id&&existing.row.requirementId===s.job.requirementId&&!["hired","rejected","withdrawn"].includes(existing.row.stage),"blocked");
      // Fence concurrent withdrawal or stage transition of an existing submission.
      check(existing.row.revision<2147483647,"conflict");
      await data.patch("candidate_submissions",submissionId,{revision:existing.row.revision+1});
    }else await data.create("candidate_submissions",submissionId,{teamId:actor.teamId,ownerId:s.job.ownerId,requirementId:s.job.requirementId,professionalId:s.candidate.$id,stage:"sourced",revision:1});
    await lockParent(data,s.parent);
    await data.patch("professionals",s.candidate.$id,{revision:c.candidateRevision+1});
    await data.patch("job_applications",id,{status:"progressing",revision:next,convertedSubmissionId:submissionId,reviewedBy:actor.userId,reviewedAt:date});
    return event("job_application",id,"progressing",a.status);
  }
  const {job,parent}=await data.staffJob(actor,id);version(job,c.revision);
  switch(c.action){
    case "edit_job":
      requirePermission(actor,"job.draft",job);check(job.status==="draft","invalid");data.assertActive(parent);
      await data.patch("jobs",id,{...content(c,now),revision:next,...clearance});await lockParent(data,parent);
      return event("job",id,"draft","draft");
    case "request_review":
      requirePermission(actor,"job.draft",job);check(job.status==="draft"&&Date.parse(job.expiresAt)>now,"invalid");data.assertActive(parent);
      await data.patch("jobs",id,{status:"review_requested",revision:next});await lockParent(data,parent);
      return event("job",id,"review_requested","draft");
    case "approve_job":
      requirePermission(actor,"job.approve",job);check(job.status==="review_requested"&&Date.parse(job.expiresAt)>now,"invalid");data.assertActive(parent);
      await data.patch("jobs",id,{status:"approved",revision:next,approvedBy:actor.userId,approvedAt:date,approvalDigest:approvalDigest({...job,approvedBy:actor.userId,approvedAt:date},config.AEC_JOB_HMAC_SECRET)});await lockParent(data,parent);
      return event("job",id,"approved",job.status);
    case "return_draft":
      requirePermission(actor,"job.approve",job);check(["approved","review_requested"].includes(job.status),"invalid");
      await data.patch("jobs",id,{status:"draft",revision:next,...clearance});
      return event("job",id,"draft",job.status,c.reason);
    case "publish_job":
      requirePermission(actor,"job.publish",job);check(job.status==="approved"&&Date.parse(job.expiresAt)>now&&job.approvedBy!==actor.userId&&approved(job,config.AEC_JOB_HMAC_SECRET),"blocked");data.assertActive(parent);
      await data.patch("jobs",id,{status:"published",publishedBy:actor.userId,publishedAt:date,revision:next});await lockParent(data,parent);
      return event("job",id,"published","approved");
    case "close_job":{
      requirePermission(actor,"job.close",job);check(["published","approved","review_requested","draft"].includes(job.status),"invalid");
      const closedStatus=effectiveJobStatus(job,now)==="expired"?"expired":"closed";
      await data.patch("jobs",id,{status:closedStatus,closedAt:date,closureReason:c.reason,revision:next});
      return event("job",id,closedStatus,job.status,c.reason);
    }
    case "reopen_job":
      requirePermission(actor,"job.approve",job);check(["closed","expired"].includes(effectiveJobStatus(job,now))&&validFuture(c.expiresAt,now,90),"invalid");data.assertActive(parent);
      await data.patch("jobs",id,{status:"draft",expiresAt:canonicalDate(c.expiresAt),revision:next,...clearance});await lockParent(data,parent);
      return event("job",id,"draft",job.status,c.reason);
  }
}
export async function executeJobCommand(db:DB,actor:StaffIdentity,config:JobsConfig,c:JobCommand,now=Date.now()):Promise<Result>{
  if(!actor.active||actor.teamId!==config.teamId||!actor.roles.some(r=>["manager","recruiter","publisher"].includes(r)))return {kind:"denied"};
  // Publishers never gain application access even if they know application IDs.
  if(["review_application","convert_application"].includes(c.action)&&!actor.roles.some(r=>r==="manager"||r==="recruiter"))return {kind:"denied"};
  const eventId=stableRowId("job-op:"+actor.teamId+":"+c.op),fingerprint=createHmac("sha256",config.AEC_JOB_HMAC_SECRET).update(JSON.stringify(Object.entries(c).sort(([a],[b])=>a.localeCompare(b)))).digest("hex");
  async function receipt():Promise<Result|null>{
    let row;try{row=await db.tables.getRow({databaseId:db.databaseId,tableId:"recruitment_events",rowId:eventId});}
    catch(error){if(providerCode(error)===404)return null;throw error;}
    const parsed=eventRow.safeParse(row);
    if(!parsed.success||parsed.data.$id!==eventId||parsed.data.teamId!==actor.teamId||parsed.data.actorId!==actor.userId||parsed.data.operationKey!==c.op||parsed.data.action!=="job."+c.action||parsed.data.fingerprint!==fingerprint)return {kind:"conflict"};
    return {kind:"replayed"};
  }
  try{
    const prior=await receipt();if(prior)return prior;
    const tx=(await db.tables.createTransaction({ttl:120})).$id;if(!tx)throw Error("Missing transaction");
    let attempted=false;
    try{
      const data=new JobData(db,actor.teamId,tx),result=await applyJobCommand(data,actor,config,c,now),date=new Date(now).toISOString();
      await data.create("recruitment_events",eventId,{teamId:actor.teamId,actorId:actor.userId,action:"job."+c.action,operationKey:c.op,fingerprint,occurredAt:date,...result});
      await data.create("audit_logs",stableRowId("audit:"+eventId),{actorType:"staff",actorId:actor.userId,action:"job."+c.action,resourceType:result.entityType,resourceId:result.entityId,outcome:"allowed",correlationId:randomUUID(),occurredAt:date});
      attempted=true;
      const commit=await db.tables.updateTransaction({transactionId:tx,commit:true});
      if(commit.status!=="committed")throw Error("Unconfirmed commit");
    }catch(e){
      if(!attempted)try{await db.tables.updateTransaction({transactionId:tx,rollback:true});}catch{/* TTL */}
      const found=await receipt();if(found)return found;
      if(e instanceof Rejected)return {kind:e.code};
      if(providerCode(e)===409)return {kind:"conflict"};
      return {kind:"unconfirmed"};
    }
    const result=await receipt();
    return result?.kind==="replayed"?{kind:"saved"}:result??{kind:"unconfirmed"};
  }catch{return {kind:"unconfirmed"};}
}
export async function runJobCommand(c:JobCommand){
  const ctx=await jobsActor();
  return ctx?executeJobCommand(ctx.db,ctx.actor,ctx.config,c):{kind:"denied" as const};
}

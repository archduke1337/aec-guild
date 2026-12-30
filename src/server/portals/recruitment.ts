import "server-only";
import { Query } from "node-appwrite";
import { z } from "zod";
import { createHash,createHmac,randomUUID } from "node:crypto";
import type { PortalIdentity } from "./session";
import type { ValidIntake } from "@/domains/intake/contracts";
import { normalizeEmail,portalProfessionalId,portalSubmissionIdentity,receiptRowSchema,stableRowId,receiptPattern,type StagedRow } from "@/domains/intake/plan";
import { appwriteId as id } from "@/domains/identity/staff";
import { leadStates,professionalStates,requirementStates,submissionStages } from "@/domains/recruitment/contracts";
import { applicationRow } from "@/domains/jobs/rows";
import { readGrant } from "@/server/governance/consent-store";
import { createIntakeStore } from "@/server/intake/appwrite-store";
import { submitIntake } from "@/server/intake/submit";
import { providerCode } from "@/server/auth/resolve";
import { JobData } from "@/server/jobs/data";
import { check,Rejected,type DB } from "@/server/recruitment/data";
import type { getPortalApplicationConfig } from "@/config/portal-env";

type PortalIntake=Exclude<ValidIntake,{kind:"contact"}>;
type AppConfig=NonNullable<ReturnType<typeof getPortalApplicationConfig>>;
const scoped=z.object({$id:id,teamId:id,portalUserId:id,$permissions:z.array(z.string())});
const receiptSchema=receiptRowSchema.extend({portalUserId:id,createdProfessionalId:id.nullish(),employerLeadId:id.nullish(),linkedJobId:id.nullish(),publicJobTitle:z.string().min(1).max(120).nullish(),$createdAt:z.iso.datetime({offset:true}),$permissions:z.array(z.string())});
const profileSchema=scoped.extend({status:z.enum(professionalStates),revision:z.number().int().min(1).max(2147483647).nullish()});
const leadSchema=scoped.extend({status:z.enum(leadStates),roleTitle:z.string().min(1).max(120),convertedRequirementId:id.nullish(),organizationId:id.nullish()});
const requirementStatus=z.object({$id:id,teamId:id,employerLeadId:id,organizationId:id,status:z.enum(requirementStates)});
const jobLink=z.object({$id:id,teamId:id,requirementId:id});
const submissionStatus=z.object({$id:id,teamId:id,professionalId:id,requirementId:id,stage:z.enum(submissionStages)});
const candidateFields=["$id","teamId","portalUserId","status","revision"];
const read=async(db:DB,tableId:string,rowId:string,fields:string[],transactionId?:string)=>{
  try{return await db.tables.getRow({databaseId:db.databaseId,tableId,rowId,queries:[Query.select(fields)],...(transactionId?{transactionId}:{})});}
  catch(e){if(providerCode(e)===404)return null;throw e;}
};
function belongs(row:{$id:string;teamId:string;portalUserId:string;$permissions:string[]},teamId:string,userId:string,rowId?:string){
  return row.teamId===teamId&&row.portalUserId===userId&&row.$permissions.length===0&&(!rowId||row.$id===rowId);
}

/** Called only with freshly resolved portal identity, never an email lookup. */
export async function submitAccountIntake(db:DB,actor:PortalIdentity,intake:PortalIntake,teamId:string,secret:string){
  if(actor.profile.kind!==(intake.kind==="professional"?"candidate":"employer")||actor.profile.authUserId!==actor.userId||
    normalizeEmail(intake.payload.email)!==normalizeEmail(actor.email))return {kind:"denied" as const};
  // Auth supplies contact email, not an identity-verification assertion. Do not
  // claim or merge existing guest records by matching unverified contact data.
  const bound={...intake,payload:{...intake.payload,email:normalizeEmail(actor.email)}} as PortalIntake;
  return submitIntake(createIntakeStore(db),bound,teamId,secret,false,portalSubmissionIdentity(bound,teamId,actor.userId,secret));
}
export async function portalCandidate(db:DB,actor:PortalIdentity,teamId:string,transactionId?:string){
  if(actor.profile.kind!=="candidate"||actor.profile.authUserId!==actor.userId)return null;
  const candidateId=portalProfessionalId(teamId,actor.userId);
  const parsed=profileSchema.safeParse(await read(db,"professionals",candidateId,candidateFields,transactionId));
  return parsed.success&&belongs(parsed.data,teamId,actor.userId,candidateId)?parsed.data:null;
}

/** An account application uses the canonical candidate, not guest intake.
 * Stable receipt identity is per account/job slug; no duplicate grant or CV.
 * Consent and job state are verified and fenced in the same transaction. */
function applicationIdentity(teamId:string,userId:string,slug:string,secret:string,policyVersion:string){
  const key=createHash("sha256").update(JSON.stringify(["aec-portal-application-v1",teamId,userId,slug])).digest("hex");
  return {key,receiptId:stableRowId("receipt:"+key),fingerprint:createHmac("sha256",secret).update(JSON.stringify([teamId,userId,slug,policyVersion])).digest("hex")};
}
type ApplyResult={kind:"created"|"replayed";reference:string}|{kind:"denied"|"unavailable"|"conflict"|"unconfirmed"};
export async function submitAccountApplication(db:DB,actor:PortalIdentity,config:AppConfig,slug:string,now=Date.now):Promise<ApplyResult>{
  if(actor.profile.kind!=="candidate"||actor.profile.authUserId!==actor.userId)return {kind:"denied"};
  const {jobs,intake}=config,teamId=jobs.teamId,policyVersion=intake.AEC_CONSENT_POLICY_VERSION;
  const identity=applicationIdentity(teamId,actor.userId,slug,intake.AEC_INTAKE_HMAC_SECRET,policyVersion);
  const store=createIntakeStore(db),candidateId=portalProfessionalId(teamId,actor.userId);
  async function receipt():Promise<ApplyResult|null>{
    const raw=await store.readReceipt(identity.receiptId);
    if(!raw)return null;
    const parsed=receiptSchema.safeParse(raw);
    if(!parsed.success||!belongs(parsed.data,teamId,actor.userId,identity.receiptId)||parsed.data.submissionKey!==identity.key||
      parsed.data.payloadFingerprint!==identity.fingerprint||parsed.data.kind!=="professional"||parsed.data.createdProfessionalId!==candidateId||!parsed.data.linkedJobId)return {kind:"conflict"};
    return {kind:"replayed",reference:parsed.data.ref};
  }
  try{
    const prior=await receipt();if(prior)return prior;
    const tx=await store.begin();
    let attempted=false,reference="";
    try{
      const data=new JobData(db,teamId,tx),job=await data.slug(slug),clock=now(),parent=await data.live(job,jobs,clock);
      const candidate=await portalCandidate(db,actor,teamId,tx);
      check(candidate&&["new","reviewed","active"].includes(candidate.status),"blocked");
      const grant=await readGrant(db,{teamId,subjectType:"professional",subjectId:candidateId,purpose:"recruitment_processing"},tx);
      check(grant?.policyVersion===policyVersion,"blocked");
      const revision=candidate.revision??1;
      check(revision<2147483647&&job.applicationRevision<2147483647&&parent.row.revision<2147483647&&parent.lead.revision<2147483647,"conflict");
      reference="AG-"+randomUUID();
      const date=new Date(clock).toISOString(),receiptId=identity.receiptId;
      const records:StagedRow[]=[
        {tableId:"intake_submissions",rowId:receiptId,data:{teamId,portalUserId:actor.userId,ref:reference,submissionKey:identity.key,kind:"professional",payloadFingerprint:identity.fingerprint,status:"received",source:"portal",policyVersion,createdProfessionalId:candidateId,linkedJobId:job.$id,publicJobTitle:job.publicTitle}},
        {tableId:"job_applications",rowId:stableRowId("application:"+receiptId),data:{teamId,jobId:job.$id,professionalId:candidateId,intakeSubmissionId:receiptId,ownerId:job.ownerId,revision:1,status:"received",appliedAt:date}},
        {tableId:"audit_logs",rowId:stableRowId(receiptId+":audit"),data:{actorType:"portal",actorId:actor.userId,action:"job.apply",resourceType:"intake_submission",resourceId:receiptId,outcome:"allowed",correlationId:randomUUID(),occurredAt:date}},
        {tableId:"notification_outbox",rowId:stableRowId(receiptId+":staff"),data:{teamId,eventKey:"intake:"+receiptId+":staff",channel:"staff_email",recipientRef:teamId,templateKey:"intake_received",payloadRef:receiptId,status:"pending",attempts:0,nextAttemptAt:date}},
      ];
      for(const row of records)await store.stage(tx,row);
      await data.patch("professionals",candidateId,{revision:revision+1});
      await data.patch("jobs",job.$id,{applicationRevision:job.applicationRevision+1});
      await data.patch("hiring_requirements",parent.row.$id,{revision:parent.row.revision+1});
      await data.patch("employer_leads",parent.lead.$id,{revision:parent.lead.revision+1});
      check(now()<Date.parse(job.expiresAt),"blocked");
      attempted=true;await store.commit(tx);
    }catch(e){
      if(!attempted)try{await store.rollback(tx);}catch{/* provider TTL */}
      const actual=await receipt();if(actual)return actual;
      if(e instanceof Rejected)return {kind:e.code==="conflict"?"conflict":"unavailable"};
      return {kind:"unconfirmed"};
    }
    const actual=await receipt();
    return actual?.kind==="replayed"&&actual.reference===reference?{kind:"created",reference}:actual??{kind:"unconfirmed"};
  }catch{return {kind:"unconfirmed"};}
}

type HistoryRow={reference:string;title:string;status:string;createdAt:string};
export async function portalHistory(db:DB,actor:PortalIdentity,teamId:string,cursor?:string){
  if(actor.profile.authUserId!==actor.userId)throw Error("Invalid portal identity");
  const cursorId=id.safeParse(cursor);
  let after:string|undefined;
  if(cursorId.success){
    const prior=receiptSchema.safeParse(await read(db,"intake_submissions",cursorId.data,["$id","teamId","portalUserId","kind","ref","submissionKey","payloadFingerprint","status","createdProfessionalId","employerLeadId","linkedJobId","publicJobTitle"]));
    if(prior.success&&belongs(prior.data,teamId,actor.userId,cursorId.data)&&prior.data.$id===stableRowId("receipt:"+prior.data.submissionKey))after=cursorId.data;
  }
  const result=await db.tables.listRows({databaseId:db.databaseId,tableId:"intake_submissions",queries:[Query.equal("teamId",teamId),Query.equal("portalUserId",actor.userId),Query.orderDesc("$createdAt"),Query.limit(20),...(after?[Query.cursorAfter(after)]:[])],total:false,ttl:0});
  const rows:HistoryRow[]=[];
  const ownCandidate=actor.profile.kind==="candidate"?await portalCandidate(db,actor,teamId):null;
  const candidateGrant=ownCandidate?await readGrant(db,{teamId,subjectType:"professional",subjectId:ownCandidate.$id,purpose:"recruitment_processing"}):null;
  for(const raw of result.rows){
    const parsed=receiptSchema.safeParse(raw);
    if(!parsed.success||!belongs(parsed.data,teamId,actor.userId))continue;
    const r=parsed.data;
    if(!receiptPattern.test(r.ref)||r.$id!==stableRowId("receipt:"+r.submissionKey))continue;
    const createdAt=r.$createdAt;
    if(actor.profile.kind==="candidate"&&r.kind==="professional"){
      if(r.createdProfessionalId!==portalProfessionalId(teamId,actor.userId))continue;
      const candidate=ownCandidate;
      if(!candidate)continue;
      const active=candidateGrant;
      if(r.linkedJobId){
        const appId=stableRowId("application:"+r.$id);
        const a=applicationRow.safeParse(await read(db,"job_applications",appId,["$id","teamId","jobId","professionalId","intakeSubmissionId","ownerId","revision","status","appliedAt","convertedSubmissionId"]));
        if(!a.success||a.data.$id!==appId||a.data.teamId!==teamId||a.data.intakeSubmissionId!==r.$id||a.data.jobId!==r.linkedJobId||a.data.professionalId!==candidate.$id||!r.publicJobTitle)continue;
        let status:string=a.data.status;
        if(active&&a.data.status==="progressing"&&a.data.convertedSubmissionId){
          const job=jobLink.safeParse(await read(db,"jobs",a.data.jobId,["$id","teamId","requirementId"]));
          const sub=submissionStatus.safeParse(await read(db,"candidate_submissions",a.data.convertedSubmissionId,["$id","teamId","professionalId","requirementId","stage"]));
          if(job.success&&sub.success&&job.data.$id===a.data.jobId&&job.data.teamId===teamId&&sub.data.teamId===teamId&&
             sub.data.professionalId===candidate.$id&&sub.data.requirementId===job.data.requirementId&&
             sub.data.$id===a.data.convertedSubmissionId&&sub.data.$id===stableRowId("submission:"+job.data.requirementId+":"+candidate.$id))status=sub.data.stage;
        }
        rows.push({reference:r.ref,title:r.publicJobTitle,status:active?status:"processing restricted",createdAt});
      }else rows.push({reference:r.ref,title:"Recruitment profile",status:active?candidate.status:"processing restricted",createdAt});
    }else if(actor.profile.kind==="employer"&&r.kind==="employer"&&r.employerLeadId===stableRowId("subject:"+r.submissionKey)){
      const lead=leadSchema.safeParse(await read(db,"employer_leads",r.employerLeadId,["$id","teamId","portalUserId","status","roleTitle","convertedRequirementId","organizationId"]));
      if(!lead.success||!belongs(lead.data,teamId,actor.userId,r.employerLeadId))continue;
      const l=lead.data,active=await readGrant(db,{teamId,subjectType:"employer_lead",subjectId:l.$id,purpose:"hiring_request_processing"});
      let status:string=l.status;
      if(active&&l.status==="converted"&&l.convertedRequirementId&&l.organizationId){
        const req=requirementStatus.safeParse(await read(db,"hiring_requirements",l.convertedRequirementId,["$id","teamId","employerLeadId","organizationId","status"]));
        if(req.success&&req.data.$id===l.convertedRequirementId&&req.data.teamId===teamId&&req.data.employerLeadId===l.$id&&req.data.organizationId===l.organizationId)status=req.data.status;
      }
      rows.push({reference:r.ref,title:l.roleTitle,status:active?status:"processing restricted",createdAt});
    }
  }
  // Queries are always scoped to team+UID and every row rechecked. Only
  // a receipt owned by this account can be used as a pagination cursor.
  return {rows,next:result.rows.length===20?String(result.rows.at(-1)?.$id??""):null};
}

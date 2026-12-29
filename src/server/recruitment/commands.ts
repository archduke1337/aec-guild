import "server-only";
import { Query } from "node-appwrite";
import { createHmac,randomUUID } from "node:crypto";
import { staffProfileSchema,type StaffIdentity } from "@/domains/identity/staff";
import { allows,canonicalDate,shareFields,validFuture,type Command } from "@/domains/recruitment/contracts";
import { eventRow,interviewRow } from "@/domains/recruitment/rows";
import { stableRowId } from "@/domains/intake/plan";
import { getRecruitmentConfig } from "@/config/recruitment-env";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { providerCode } from "@/server/auth/resolve";
import { eligibleMemberIds,isManager,recruitmentActor,introductionWithdrawalActor } from "./access";
import { Data,check,Rejected,type DB } from "./data";

type Config=NonNullable<ReturnType<typeof getRecruitmentConfig>>;
type Event={entityType:string;entityId:string;reason?:string;fromState?:string;toState?:string};
type Result={kind:"saved"|"replayed"}|{kind:"denied"|"conflict"|"invalid"|"blocked"|"unconfirmed"};
const version=(row:{revision?:number|null},expected:number)=>check((row.revision??1)===expected&&expected<2147483647,"conflict");
function change(entityType:string,entityId:string,fromState?:string,toState?:string,reason?:string):Event{
  return {entityType,entityId,...(fromState?{fromState}:{}),...(toState?{toState}:{}),...(reason?{reason}:{})};
}
const managerActions=new Set<Command["action"]>(["assign_lead","assign_candidate","convert_lead","approve_organization","requirement_stage","approve_introduction","record_introduction","revoke_introduction"]);
const terminalSubmission=["hired","rejected","withdrawn"];
const activeRequirement=(row:{status:string;filledCount:number;openings:number})=>row.status==="active"&&row.filledCount<row.openings;
const introductionActions=new Set<Command["action"]>(["approve_introduction","record_introduction","schedule_interview"]);
const validCandidate=(row:{status:string})=>row.status==="active";
async function interviews(data:Data,s:Awaited<ReturnType<Data["submission"]>>){
  const submissionId=s.row.$id;
  const result=await data.db.tables.listRows({databaseId:data.db.databaseId,tableId:"interviews",queries:[Query.equal("teamId",data.actor.teamId),Query.equal("submissionId",submissionId),Query.limit(50)],total:true,ttl:0,...data.params()});
  check(result.total===result.rows.length,"blocked");
  const rows=result.rows.map(row=>interviewRow.parse(row));
  check(rows.every(row=>row.teamId===data.actor.teamId&&row.submissionId===submissionId&&row.requirementId===s.requirement.$id&&row.ownerId===s.row.ownerId));
  return rows;
}
async function ensureNoOpenFollowups(data:Data,id:string){
  const result=await data.db.tables.listRows({databaseId:data.db.databaseId,tableId:"follow_ups",queries:[Query.equal("teamId",data.actor.teamId),Query.equal("entityId",id),Query.equal("status","open"),Query.limit(1)],total:true,ttl:0,...data.params()});
  check(result.total===0&&result.rows.length===0,"blocked");
}
async function assignee(data:Data,id:string,eligible:string[]){
  check(eligible.includes(id),"blocked");
  const profile=await data.get("staff_profiles",id,staffProfileSchema);
  check(profile.active&&profile.authUserId===id,"blocked");
}
/** Deterministic command handlers: every resource and parent is resolved in the transaction. */
export async function applyCommand(data:Data,command:Command,config:Config,eligible:string[],now:number):Promise<Event>{
  const {actor}=data,{id,revision}=command;
  const date=new Date(now).toISOString(),next=revision+1;
  if(managerActions.has(command.action))check(isManager(actor));
  if(introductionActions.has(command.action))check(config.introductionEnabled,"blocked");
  switch(command.action){
    case "assign_lead":{
      const row=await data.lead(id);version(row,revision);
      check(!["converted","closed","spam"].includes(row.status)&&row.ownerId!==command.assignee,"invalid");
      await assignee(data,command.assignee,eligible);
      await ensureNoOpenFollowups(data,id);
      await data.patch("employer_leads",id,{ownerId:command.assignee,revision:next});
      return change("employer_lead",id,row.ownerId??"unassigned",command.assignee);
    }
    case "lead_stage":{
      const row=await data.lead(id);version(row,revision);
      check(allows("lead",row.status,command.target),"invalid");
      check(row.ownerId||["closed","spam"].includes(command.target),"blocked");
      await data.patch("employer_leads",id,{status:command.target,revision:next});
      return change("employer_lead",id,row.status,command.target,command.reason);
    }
    case "assign_candidate":{
      const row=await data.candidate(id);version(row,revision);
      check(!["archived","withdrawn"].includes(row.status)&&row.ownerId!==command.assignee,"invalid");
      await assignee(data,command.assignee,eligible);
      await ensureNoOpenFollowups(data,id);
      await data.patch("professionals",id,{ownerId:command.assignee,revision:next});
      return change("professional",id,row.ownerId??"unassigned",command.assignee);
    }
    case "candidate_status":{
      const row=await data.candidate(id);version(row,revision);
      check(allows("professional",row.status,command.target)&&row.ownerId,"invalid");
      await data.patch("professionals",id,{status:command.target,revision:next});
      return change("professional",id,row.status,command.target,command.reason);
    }
    case "convert_lead":{
      const row=await data.lead(id);version(row,revision);
      check(row.status==="qualified"&&row.ownerId&&!row.convertedRequirementId&&!row.organizationId,"blocked");
      await assignee(data,row.ownerId,eligible);
      const org=stableRowId("org:"+id),mandate=stableRowId("requirement:"+id);
      await data.create("organizations",org,{teamId:actor.teamId,ownerId:row.ownerId,revision:1,legalDisplayName:row.companyName,city:row.city,legitimacyStatus:"pending"});
      await data.create("employer_contacts",stableRowId("contact:"+id),{teamId:actor.teamId,organizationId:org,employerLeadId:id,name:row.contactName,email:row.email,phone:row.phone,...(row.designation?{designation:row.designation}:{})});
      await data.create("hiring_requirements",mandate,{teamId:actor.teamId,ownerId:row.ownerId,revision:1,organizationId:org,employerLeadId:id,title:row.roleTitle,disciplineId:row.disciplineId,openings:row.openings,filledCount:0,city:row.city,urgency:row.urgency,status:"draft"});
      await data.patch("employer_leads",id,{status:"converted",organizationId:org,convertedRequirementId:mandate,revision:next});
      return change("employer_lead",id,row.status,"converted");
    }
    case "approve_organization":{
      // ID is the mandate ID, revision is the organization revision.
      const {org}=await data.requirement(id);version(org,revision);
      check(org.legitimacyStatus==="pending","invalid");
      await data.patch("organizations",org.$id,{legitimacyStatus:"approved",reviewRef:command.reference,reviewedAt:date,revision:next});
      return change("organization",org.$id,"pending","approved");
    }
    case "requirement_stage":{
      const {row,org}=await data.requirement(id);version(row,revision);
      check(allows("requirement",row.status,command.target),"invalid");
      if(command.target==="approved")check(org.legitimacyStatus==="approved"&&command.reference,"blocked");
      if(command.target==="active")check(org.legitimacyStatus==="approved"&&row.agreementRef&&row.filledCount<row.openings,"blocked");
      await data.patch("hiring_requirements",id,{status:command.target,revision:next,...(command.target==="approved"?{agreementRef:command.reference}:{}),...(command.target==="active"?{activatedAt:row.activatedAt??date}:{}),...(["closed","cancelled"].includes(command.target)?{closedAt:date}:{})});
      return change("hiring_requirement",id,row.status,command.target,command.reason);
    }
    case "link_candidate":{
      const {row,org}=await data.requirement(id);version(row,revision);
      check(activeRequirement(row)&&org.legitimacyStatus==="approved","blocked");
      const candidate=await data.candidate(command.candidateId);
      check(validCandidate(candidate)&&candidate.ownerId,"blocked");
      const submission=stableRowId("submission:"+id+":"+candidate.$id);
      await data.create("candidate_submissions",submission,{teamId:actor.teamId,ownerId:row.ownerId,requirementId:id,professionalId:candidate.$id,stage:"sourced",revision:1});
      await data.patch("hiring_requirements",id,{revision:next});
      return change("candidate_submission",submission,undefined,"sourced");
    }
    case "submission_stage":{
      const s=await data.submission(id);version(s.row,revision);
      check(allows("submission",s.row.stage,command.target),"invalid");
      const terminal=["rejected","withdrawn"].includes(command.target);
      if(!terminal){
        check(activeRequirement(s.requirement)&&s.org.legitimacyStatus==="approved"&&validCandidate(s.candidate),"blocked");
        if(command.target==="screened")check(command.screening,"invalid");
        if(["offer","hired"].includes(command.target)){
          check(config.introductionEnabled,"blocked");await data.activeShare(s,now,true,config.AEC_INTRODUCTION_NOTICE_VERSION);
          const list=await interviews(data,s);
          check(list.some(i=>i.status==="completed")&&!list.some(i=>i.status==="scheduled"),"blocked");
        }
      }
      if(command.target==="hired"){
        const filled=s.requirement.filledCount+1;
        check(filled<=s.requirement.openings&&s.requirement.revision<2147483647,"conflict");
        await data.patch("hiring_requirements",s.requirement.$id,{filledCount:filled,revision:s.requirement.revision+1,...(filled===s.requirement.openings?{status:"filled",closedAt:date}:{})});
      }
      await data.patch("candidate_submissions",id,{stage:command.target,revision:next,...(command.target==="screened"?{screeningSummary:command.screening}:{}),...(terminal?{rejectionReason:command.reason}:{})});
      return change("candidate_submission",id,s.row.stage,command.target,command.reason);
    }
    case "approve_introduction":{
      const s=await data.submission(id);version(s.row,revision);
      check(s.row.stage==="shortlisted"&&activeRequirement(s.requirement)&&s.org.legitimacyStatus==="approved"&&!!s.requirement.agreementRef&&validCandidate(s.candidate)&&!s.row.consentRecordId&&validFuture(command.expiresAt,now,30)&&config.AEC_INTRODUCTION_NOTICE_VERSION,"blocked");
      const consent=stableRowId("introduction-consent:"+id),share=stableRowId("share:"+id);
      await data.create("consent_records",consent,{teamId:actor.teamId,subjectType:"professional",subjectId:s.candidate.$id,purpose:"employer_introduction",scopeRef:s.requirement.$id,policyVersion:config.AEC_INTRODUCTION_NOTICE_VERSION,status:"granted",source:"staff_verified_specific_consent",grantedAt:date,recordedBy:actor.userId,verificationRef:id,reasonCode:"verified_specific_consent"});
      await data.create("profile_shares",share,{teamId:actor.teamId,requirementId:s.requirement.$id,professionalId:s.candidate.$id,organizationId:s.org.$id,submissionId:id,consentRecordId:consent,approvedBy:actor.userId,approvalRef:command.reference,policyVersion:config.AEC_INTRODUCTION_NOTICE_VERSION,allowedFields:shareFields,status:"approved",expiresAt:canonicalDate(command.expiresAt),revision:1});
      await data.patch("candidate_submissions",id,{consentRecordId:consent,revision:next});
      return change("candidate_submission",id,undefined,"introduction_approved");
    }
    case "record_introduction":{
      const s=await data.submission(id);version(s.row,revision);
      check(s.row.stage==="shortlisted"&&activeRequirement(s.requirement)&&s.org.legitimacyStatus==="approved"&&validCandidate(s.candidate),"blocked");
      const share=await data.activeShare(s,now,false,config.AEC_INTRODUCTION_NOTICE_VERSION);
      check(share.revision<2147483647,"conflict");
      await data.patch("profile_shares",share.$id,{status:"shared",sharedAt:date,disclosureRef:command.reference,revision:share.revision+1});
      await data.patch("candidate_submissions",id,{stage:"introduced",introducedAt:date,revision:next});
      return change("candidate_submission",id,s.row.stage,"introduced");
    }
    case "revoke_introduction":{
      const {row,share}=await data.withdrawableIntroduction(id);version(row,revision);
      check(share.revision<2147483647,"conflict");
      await data.create("consent_records",stableRowId("withdrawal:"+share.consentRecordId),{teamId:actor.teamId,subjectType:"professional",subjectId:row.professionalId,purpose:"employer_introduction",scopeRef:row.requirementId,policyVersion:share.policyVersion,status:"withdrawn",withdrawnAt:date,eventOf:share.consentRecordId,source:"staff_verified_request",recordedBy:actor.userId,verificationRef:id,reasonCode:"verified_specific_withdrawal"});
      await data.patch("profile_shares",share.$id,{status:"revoked",revokedAt:date,revision:share.revision+1});
      await data.patch("candidate_submissions",id,{revision:next});
      return change("candidate_submission",id,share.status,"introduction_revoked",command.reference);
    }
    case "schedule_interview":{
      const s=await data.submission(id);version(s.row,revision);
      check(["introduced","interviewing"].includes(s.row.stage)&&activeRequirement(s.requirement)&&s.org.legitimacyStatus==="approved"&&validCandidate(s.candidate)&&validFuture(command.scheduledAt,now,180),"blocked");
      await data.activeShare(s,now,true,config.AEC_INTRODUCTION_NOTICE_VERSION);
      const list=await interviews(data,s);
      check(!list.some(i=>i.status==="scheduled"),"conflict");
      const interview=stableRowId("interview:"+actor.teamId+":"+command.op);
      await data.create("interviews",interview,{teamId:actor.teamId,ownerId:s.row.ownerId,submissionId:id,requirementId:s.requirement.$id,scheduledAt:canonicalDate(command.scheduledAt),format:command.format,reference:command.reference,status:"scheduled",revision:1});
      await data.patch("candidate_submissions",id,{stage:"interviewing",revision:next});
      return change("interview",interview,undefined,"scheduled");
    }
    case "interview_status":{
      const {row,submission:s}=await data.interview(id);version(row,revision);
      check(row.status==="scheduled","invalid");
      if(command.target==="completed"){
        check(config.introductionEnabled&&s.row.stage==="interviewing"&&activeRequirement(s.requirement)&&validCandidate(s.candidate)&&Date.parse(row.scheduledAt)<=now,"blocked");
        await data.activeShare(s,now,true,config.AEC_INTRODUCTION_NOTICE_VERSION);
      }
      await data.patch("interviews",id,{status:command.target,outcome:command.reason,revision:next});
      return change("interview",id,row.status,command.target,command.reason);
    }
    case "create_followup":{
      const row=await data.entity(command.entityType,id);version(row,revision);
      check(row.ownerId&&validFuture(command.dueAt,now,365),"invalid");
      if("stage" in row)check(!terminalSubmission.includes(row.stage),"invalid");
      if("status" in row)check(!["closed","spam","converted","cancelled","filled","archived","withdrawn"].includes(row.status),"invalid");
      const followup=stableRowId("followup:"+actor.teamId+":"+command.op);
      const entityTables={employer_lead:"employer_leads",professional:"professionals",hiring_requirement:"hiring_requirements",candidate_submission:"candidate_submissions"};
      await data.patch(entityTables[command.entityType],id,{revision:next});
      await data.create("follow_ups",followup,{teamId:actor.teamId,entityType:command.entityType,entityId:id,assignedTo:row.ownerId,dueAt:canonicalDate(command.dueAt),summary:command.summary,status:"open",revision:1});
      return change("follow_up",followup,undefined,"open");
    }
    case "followup_status":{
      const row=await data.followup(id);version(row,revision);
      check(row.status==="open","invalid");
      await data.patch("follow_ups",id,{status:command.target,reason:command.reason,completedAt:date,revision:next});
      return change("follow_up",id,row.status,command.target,command.reason);
    }
  }
}
function fingerprint(command:Command,secret:string){
  const entries=Object.entries(command).sort(([a],[b])=>a.localeCompare(b));
  return createHmac("sha256",secret).update(JSON.stringify(entries)).digest("hex");
}
/** Operation receipt and audit share the same transaction as all domain writes. */
export async function executeCommand(db:DB,actor:StaffIdentity,config:Config,command:Command,eligible:string[],now=Date.now()):Promise<Result>{
  if(!actor.active||(!actor.roles.includes("manager")&&!actor.roles.includes("recruiter"))||(managerActions.has(command.action)&&!isManager(actor)))return {kind:"denied"};
  const eventId=stableRowId("recruitment-op:"+actor.teamId+":"+command.op),digest=fingerprint(command,config.AEC_RECRUITMENT_HMAC_SECRET);
  async function receipt():Promise<Result|null>{
    let raw;
    try{raw=await db.tables.getRow({databaseId:db.databaseId,tableId:"recruitment_events",rowId:eventId});}
    catch(error){if(providerCode(error)===404)return null;throw error;}
    const event=eventRow.safeParse(raw);
    if(!event.success||event.data.$id!==eventId||event.data.teamId!==actor.teamId||event.data.actorId!==actor.userId||event.data.operationKey!==command.op||event.data.action!==command.action||event.data.fingerprint!==digest)return {kind:"conflict"};
    return {kind:"replayed"};
  }
  try{
    const prior=await receipt();if(prior)return prior;
    const tx=(await db.tables.createTransaction({ttl:120})).$id;
    if(!tx)throw Error("Missing transaction");
    let attempted=false;
    try{
      const data=new Data(db,actor,tx),event=await applyCommand(data,command,config,eligible,now);
      await data.fenceReads();
      const date=new Date(now).toISOString();
      await data.create("recruitment_events",eventId,{teamId:actor.teamId,actorId:actor.userId,action:command.action,operationKey:command.op,fingerprint:digest,occurredAt:date,...event});
      await data.create("audit_logs",stableRowId("recruitment-audit:"+eventId),{actorType:"staff",actorId:actor.userId,action:"recruitment."+command.action,resourceType:event.entityType,resourceId:event.entityId,outcome:"allowed",correlationId:randomUUID(),occurredAt:date});
      attempted=true;
      const result=await db.tables.updateTransaction({transactionId:tx,commit:true});
      if(result.status!=="committed")throw Error("Unconfirmed commit");
    }catch(error){
      if(!attempted)try{await db.tables.updateTransaction({transactionId:tx,rollback:true});}catch{/* TTL expires */}
      const existing=await receipt();if(existing)return existing;
      if(error instanceof Rejected)return {kind:error.code};
      if(providerCode(error)===409)return {kind:"conflict"};
      return {kind:"unconfirmed"};
    }
    const confirmed=await receipt();
    return confirmed?.kind==="replayed"?{kind:"saved"}:confirmed??{kind:"unconfirmed"};
  }catch{return {kind:"unconfirmed"};}
}
export async function runCommand(command:Command){
  const ctx=command.action==="revoke_introduction"?await introductionWithdrawalActor():await recruitmentActor();
  if(!ctx)return {kind:"denied"} as const;
  try{
    const eligible=["assign_lead","assign_candidate","convert_lead"].includes(command.action)?await eligibleMemberIds(ctx.actor,ctx.config):[];
    return executeCommand(createRuntimeClient(),ctx.actor,ctx.config,command,eligible);
  }catch{return {kind:"unconfirmed"} as const;}
}

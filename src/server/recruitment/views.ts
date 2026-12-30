import "server-only";
import { Query } from "node-appwrite";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { requirementRow,submissionRow,interviewRow,followupRow } from "@/domains/recruitment/rows";
import { allows,transitions } from "@/domains/recruitment/contracts";
import { audit } from "@/server/security/audit";
import { isManager,recruitmentActor,assignableStaff,introductionWithdrawalActor } from "./access";
import { Data,Rejected } from "./data";
import type { z } from "zod";
async function context(){
  const ctx=await recruitmentActor();
  return ctx?{...ctx,data:new Data(createRuntimeClient(),ctx.actor),manager:isManager(ctx.actor)}:null;
}
const missing=(e:unknown)=>e instanceof Rejected;
async function safe<T>(fn:()=>Promise<T>):Promise<T|null>{try{return await fn();}catch(e){if(missing(e))return null;throw e;}}
const next=(kind:keyof typeof transitions,from:string)=>Object.keys(transitions[kind]).filter(to=>allows(kind,from,to));
const pg=(page:number)=>Number.isSafeInteger(page)&&page>0&&page<=40?page:1;
const pageSize=10;
type Context=NonNullable<Awaited<ReturnType<typeof context>>>;
async function pageRows<T extends {$id:string;teamId:string}>(ctx:Context,tableId:string,schema:z.ZodType<T>,page:number,owner="ownerId",extra:string[]=[],order=Query.orderDesc("$createdAt")){
  const p=pg(page),queries=[Query.equal("teamId",ctx.actor.teamId),Query.limit(pageSize),Query.offset((p-1)*pageSize),order,...extra];
  if(!ctx.manager)queries.push(Query.equal(owner,ctx.actor.userId));
  const result=await ctx.data.db.tables.listRows({databaseId:ctx.data.db.databaseId,tableId,queries,total:false,ttl:0});
  return {rows:result.rows.map(row=>schema.parse(row)).filter(row=>row.teamId===ctx.actor.teamId),page:p,hasNext:result.rows.length===pageSize&&p<40};
}
async function log(ctx:Context,type:"hiring_requirement"|"candidate_submission"|"follow_up"|"organization",id?:string){
  await audit({actorId:ctx.actor.userId,action:"recruitment.read",resourceType:type,resourceId:id,outcome:"allowed"});
}
export async function leadControls(id:string){
  const ctx=await context();if(!ctx)return null;
  return safe(async()=>{const row=await ctx.data.lead(id);return {revision:row.revision,ownerId:row.ownerId,manager:ctx.manager,status:row.status,targets:next("lead",row.status),mandateId:row.convertedRequirementId,assignees:ctx.manager&&!["converted","spam","closed"].includes(row.status)?await assignableStaff():[]};});
}
export async function candidateControls(id:string){
  const ctx=await context();if(!ctx)return null;
  return safe(async()=>{const row=await ctx.data.candidate(id);return {revision:row.revision??1,ownerId:row.ownerId,manager:ctx.manager,status:row.status,targets:next("professional",row.status),assignees:ctx.manager&&!["archived","withdrawn"].includes(row.status)?await assignableStaff():[]};});
}
export async function listRequirements(page:number){
  const ctx=await context();if(!ctx)return null;
  const result=await pageRows(ctx,"hiring_requirements",requirementRow,page);
  const rows=await Promise.all(result.rows.map(item=>safe(async()=>{
    const {row,org}=await ctx.data.requirement(item.$id);
    return {id:row.$id,title:row.title,company:org.legalDisplayName,city:row.city,status:row.status,filled:row.filledCount,openings:row.openings};
  })));
  await log(ctx,"hiring_requirement");
  return {...result,rows:rows.filter(row=>row!==null)};
}
export async function getRequirement(id:string,page:number){
  const ctx=await context();if(!ctx)return null;
  return safe(async()=>{
    const {row,org}=await ctx.data.requirement(id);
    const result=await pageRows(ctx,"candidate_submissions",submissionRow,page,"ownerId",[Query.equal("requirementId",id)]);
    const submissions=await Promise.all(result.rows.map(item=>safe(async()=>{
      const s=await ctx.data.submission(item.$id);
      if(s.requirement.$id!==id)return null;
      return {id:s.row.$id,name:s.candidate.fullName,stage:s.row.stage,discipline:s.candidate.disciplineId};
    })));
    await log(ctx,"hiring_requirement",id);
    return {id,title:row.title,city:row.city,status:row.status,openings:row.openings,filled:row.filledCount,discipline:row.disciplineId,revision:row.revision,leadId:row.employerLeadId,company:org.legalDisplayName,orgId:org.$id,orgRevision:org.revision,legitimacy:org.legitimacyStatus,manager:ctx.manager,targets:next("requirement",row.status),agreementRef:row.agreementRef??null,
      rows:submissions.filter(s=>s!==null),page:result.page,hasNext:result.hasNext};
  });
}
export async function getOrganization(id:string){
  const ctx=await context();if(!ctx)return null;
  return safe(async()=>{
    const result=await ctx.data.db.tables.listRows({databaseId:ctx.data.db.databaseId,tableId:"hiring_requirements",queries:[Query.equal("teamId",ctx.actor.teamId),Query.equal("organizationId",id),Query.limit(2)],total:true,ttl:0});
    if(result.total!==1||result.rows.length!==1)return null;
    const {row,org}=await ctx.data.requirement(requirementRow.parse(result.rows[0]).$id);
    if(org.$id!==id)return null;
    await log(ctx,"organization",id);
    return {id,name:org.legalDisplayName,city:org.city,status:org.legitimacyStatus,requirementId:row.$id,leadId:row.employerLeadId,reviewedAt:org.reviewedAt??null};
  });
}
export async function linkableCandidates(requirementId:string, page:number){
  const ctx=await context();if(!ctx)return null;
  return safe(async()=>{
    const {row}=await ctx.data.requirement(requirementId);
    if(row.status!=="active")return null;
    // Reuse existing consent-scoped candidate records; never search contact data.
    const {listProfessionals}=await import("@/server/repositories/professionals");
    const result=await listProfessionals(page);
    if(!result)return null;
    return {...result,rows:result.rows.filter(row=>row.status==="active")};
  });
}
export async function listSubmissions(page:number,stage?:string){
  const ctx=await context();if(!ctx)return null;
  const extra=stage&&Object.hasOwn(transitions.submission,stage)?[Query.equal("stage",stage)]:[];
  const result=await pageRows(ctx,"candidate_submissions",submissionRow,page,"ownerId",extra);
  const rows=await Promise.all(result.rows.map(item=>safe(async()=>{
    const s=await ctx.data.submission(item.$id);
    return {id:s.row.$id,name:s.candidate.fullName,mandate:s.requirement.title,company:s.org.legalDisplayName,stage:s.row.stage,requirementId:s.requirement.$id};
  })));
  await log(ctx,"candidate_submission");
  return {...result,rows:rows.filter(row=>row!==null)};
}
export async function getSubmission(id:string){
  const ctx=await context();if(!ctx)return null;
  return safe(async()=>{
    const s=await ctx.data.submission(id);
    const share=s.row.consentRecordId?await safe(()=>ctx.data.share(s)):null;
    const validShare=ctx.config.introductionEnabled&&share&&share.status!=="revoked"?Boolean(await safe(()=>ctx.data.activeShare(s,Date.now(),share.status==="shared",ctx.config.AEC_INTRODUCTION_NOTICE_VERSION))):false;
    const result=await ctx.data.db.tables.listRows({databaseId:ctx.data.db.databaseId,tableId:"interviews",queries:[Query.equal("teamId",ctx.actor.teamId),Query.equal("submissionId",id),Query.orderDesc("scheduledAt"),Query.limit(50)],total:true,ttl:0});
    if(result.total!==result.rows.length)throw Error("Interviews require review");
    const interviews=result.rows.map(r=>interviewRow.parse(r)).filter(r=>r.teamId===ctx.actor.teamId&&r.submissionId===id&&r.requirementId===s.requirement.$id&&r.ownerId===s.row.ownerId).map(r=>({id:r.$id,revision:r.revision,scheduledAt:r.scheduledAt,status:r.status,format:r.format,outcome:r.outcome??null}));
    await log(ctx,"candidate_submission",id);
    return {id,revision:s.row.revision,stage:s.row.stage,name:s.candidate.fullName,candidateId:s.candidate.$id,title:s.requirement.title,company:s.org.legalDisplayName,requirementId:s.requirement.$id,requirementStatus:s.requirement.status,screening:s.row.screeningSummary??null,reason:s.row.rejectionReason??null,manager:ctx.manager,agreementRef:ctx.manager?s.requirement.agreementRef??null:null,introductionEnabled:ctx.config.introductionEnabled,targets:next("submission",s.row.stage),
      share:share?{status:share.status,expiresAt:share.expiresAt,valid:validShare}:null,interviews};
  });
}
export async function listFollowups(page:number){
  const ctx=await context();if(!ctx)return null;
  const result=await pageRows(ctx,"follow_ups",followupRow,page,"assignedTo",[],Query.orderAsc("dueAt"));
  const rows=await Promise.all(result.rows.map(item=>safe(async()=>{
    const row=await ctx.data.followup(item.$id);
    return {id:row.$id,revision:row.revision??1,entityId:row.entityId,entityType:row.entityType,dueAt:row.dueAt,summary:row.summary,status:row.status,overdue:row.status==="open"&&Date.parse(row.dueAt)<Date.now()};
  })));
  await log(ctx,"follow_up");
  return {...result,rows:rows.filter(row=>row!==null)};
}


/** Manager-only privacy index remains usable when normal profile consent is gone. */
export async function listIntroductionWithdrawals(page:number){
  const session=await introductionWithdrawalActor();if(!session)return null;
  const ctx={...session,manager:true,data:new Data(createRuntimeClient(),session.actor)};
  const p=pg(page),result=await ctx.data.db.tables.listRows({databaseId:ctx.data.db.databaseId,tableId:"profile_shares",queries:[Query.equal("teamId",ctx.actor.teamId),Query.equal("status",["approved","shared"]),Query.select(["$id","teamId","submissionId"]),Query.limit(pageSize),Query.offset((p-1)*pageSize),Query.orderDesc("$createdAt")],total:false,ttl:0});
  const rows=await Promise.all(result.rows.map(raw=>safe(async()=>{
    if(raw.teamId!==ctx.actor.teamId||typeof raw.submissionId!=="string")return null;
    const {row,share}=await ctx.data.withdrawableIntroduction(raw.submissionId);
    if(share.$id!==raw.$id)return null;
    return {id:row.$id,revision:row.revision,stage:row.stage,professionalId:row.professionalId,requirementId:row.requirementId,status:share.status,expiresAt:share.expiresAt};
  })));
  await log(ctx,"candidate_submission");
  return {rows:rows.filter(r=>r!==null),page:p,hasNext:result.rows.length===pageSize&&p<40};
}

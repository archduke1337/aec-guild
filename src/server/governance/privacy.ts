import "server-only";
import { Query } from "node-appwrite";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { appwriteId,type StaffIdentity } from "@/domains/identity/staff";
import { verificationMethods,type VerificationMethod,type ConsentScope,consentRow } from "@/domains/governance/consent";
import { receiptPattern,normalizeEmail,stableRowId } from "@/domains/intake/plan";
import { currentStaff } from "@/server/auth/session";
import { authorize } from "@/server/authorization/policy";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { readGrant,activeConsentSubjects,type DataAccess } from "./consent-store";
import { providerCode } from "@/server/auth/resolve";
import { audit } from "@/server/security/audit";

const requestSchema=z.object({
  $id:appwriteId,teamId:appwriteId,name:z.string().max(120),email:z.email(),phone:z.string().max(24).nullish(),
  category:z.enum(["general","hiring","privacy_withdrawal"]),message:z.string().max(1500),status:z.string().max(32),
  relatedRef:z.string().regex(receiptPattern).nullish(),privacyPurpose:z.enum(["recruitment_processing","hiring_request_processing","marketing"]).nullish(),
  $createdAt:z.iso.datetime({offset:true}),
});
const requestFields=["$id","teamId","name","email","phone","category","message","status","relatedRef","privacyPurpose","$createdAt"];
type PrivacyRequest=z.infer<typeof requestSchema>;
const linkSchema=z.object({$id:appwriteId,teamId:appwriteId,ref:z.string().regex(receiptPattern),kind:z.enum(["employer","professional","contact"]),createdProfessionalId:appwriteId.nullish(),employerLeadId:appwriteId.nullish()});
const subjectSchema=z.object({$id:appwriteId,teamId:appwriteId,email:z.email(),revision:z.number().int().min(1).max(2147483647).nullish()});
export const withdrawInput=z.strictObject({requestId:appwriteId,method:z.enum(verificationMethods),attested:z.literal(true)});

async function manager():Promise<StaffIdentity|null>{
  const session=await currentStaff();
  return session.status==="authenticated"&&authorize(session.actor,"consent.manage",{confirmedTeamAccess:true})?session.actor:null;
}
async function readRequest(db:DataAccess,id:string,teamId:string,transactionId?:string){
  let raw;
  try{
    raw=await db.tables.getRow({databaseId:db.databaseId,tableId:"contact_inquiries",rowId:id,queries:[Query.select(requestFields)],...(transactionId?{transactionId}:{})});
  }catch(error){if(providerCode(error)===404)return null;throw error;}
  const parsed=requestSchema.safeParse(raw);
  if(!parsed.success||parsed.data.$id!==id||parsed.data.teamId!==teamId)return null;
  // The inquiry itself needs a processing grant; this is independent of the
  // original subject's consent that is being withdrawn.
  const grant=await readGrant(db,{teamId,subjectType:"contact_inquiry",subjectId:id,purpose:"contact_request_processing"},transactionId);
  return grant?parsed.data:null;
}

async function resolveWithdrawal(db:DataAccess,request:PrivacyRequest,transactionId?:string){
  if(request.category!=="privacy_withdrawal"||request.status!=="new"||!request.relatedRef||!request.privacyPurpose)return null;
  const teamId=request.teamId,params=transactionId?{transactionId}:{};
  const receipts=await db.tables.listRows({databaseId:db.databaseId,tableId:"intake_submissions",queries:[
    Query.equal("teamId",teamId),Query.equal("ref",request.relatedRef),Query.limit(2),Query.select(["$id","teamId","ref","kind","createdProfessionalId","employerLeadId"])
  ],total:true,ttl:0,...params});
  if(receipts.total!==1||receipts.rows.length!==1)return null;
  const receipt=linkSchema.safeParse(receipts.rows[0]);
  if(!receipt.success||receipt.data.teamId!==teamId||receipt.data.ref!==request.relatedRef||receipt.data.kind==="contact")return null;
  const candidate=receipt.data.kind==="professional";
  const subjectId=candidate?receipt.data.createdProfessionalId:receipt.data.employerLeadId;
  const allowedPurpose=candidate?"recruitment_processing":"hiring_request_processing";
  if(!subjectId||(request.privacyPurpose!==allowedPurpose&&request.privacyPurpose!=="marketing"))return null;
  let row;
  try{row=await db.tables.getRow({databaseId:db.databaseId,tableId:candidate?"professionals":"employer_leads",rowId:subjectId,queries:[Query.select(["$id","teamId","email","revision"])],...params});}
  catch(error){if(providerCode(error)===404)return null;throw error;}
  const subject=subjectSchema.safeParse(row);
  if(!subject.success||subject.data.teamId!==teamId||subject.data.$id!==subjectId||normalizeEmail(subject.data.email)!==normalizeEmail(request.email))return null;
  // Email equality is only a lookup constraint, never identity verification.
  const scope:ConsentScope={teamId,subjectType:candidate?"professional":"employer_lead",subjectId,purpose:request.privacyPurpose};
  const grant=await readGrant(db,scope,transactionId);
  return grant?{grant,scope,revision:subject.data.revision??1}:null;
}
export async function listInquiries(page:number){
  const actor=await manager();if(!actor)return null;
  const {tables,databaseId}=createRuntimeClient();
  const p=Number.isInteger(page)&&page>=1&&page<=40?page:1;
  const result=await tables.listRows({databaseId,tableId:"contact_inquiries",queries:[Query.equal("teamId",actor.teamId),Query.limit(25),Query.offset((p-1)*25),Query.orderDesc("$createdAt"),Query.select(requestFields)],total:false,ttl:0});
  const scoped=result.rows.map(row=>requestSchema.parse(row)).filter(row=>row.teamId===actor.teamId);
  const grants=await activeConsentSubjects(actor.teamId,"contact_inquiry","contact_request_processing",scoped.map(row=>row.$id));
  await audit({actorId:actor.userId,action:"inquiry.read",resourceType:"contact_inquiry",outcome:"allowed"});
  return {rows:scoped.filter(row=>grants.has(row.$id)).map(row=>({id:row.$id,name:row.name,category:row.category,status:row.status,createdAt:row.$createdAt})),page:p,hasNext:result.rows.length===25&&p<40};
}
export async function getInquiry(id:string){
  if(!appwriteId.safeParse(id).success)return null;
  const actor=await manager();if(!actor)return null;
  const db=createRuntimeClient();
  const request=await readRequest(db,id,actor.teamId);
  if(!request)return null;
  const ready=Boolean(await resolveWithdrawal(db,request));
  await audit({actorId:actor.userId,action:"inquiry.read",resourceType:"contact_inquiry",resourceId:id,outcome:"allowed"});
  return {id,name:request.name,email:request.email,phone:request.phone,message:request.message,category:request.category,status:request.status,relatedRef:request.relatedRef,privacyPurpose:request.privacyPurpose,ready};
}

export async function withdrawConsent(requestId:string,method:VerificationMethod){
  const actor=await manager();
  if(!actor||!appwriteId.safeParse(requestId).success||!verificationMethods.includes(method))return "denied" as const;
  const db=createRuntimeClient(),{tables,databaseId}=db;
  const tx=(await tables.createTransaction({ttl:120})).$id;
  if(!tx)throw new Error("Missing transaction");
  let attempted=false,withdrawalId:string|undefined,grantId:string|undefined;
  try{
    const request=await readRequest(db,requestId,actor.teamId,tx);
    const target=request?await resolveWithdrawal(db,request,tx):null;
    if(!target){await tables.updateTransaction({transactionId:tx,rollback:true});return "unmatched" as const;}
    grantId=target.grant.$id;
    withdrawalId=stableRowId("withdrawal:"+grantId);
    const date=new Date().toISOString();
    await tables.createRow({databaseId,tableId:"consent_records",rowId:withdrawalId,permissions:[],transactionId:tx,data:{
      ...target.scope,policyVersion:target.grant.policyVersion,status:"withdrawn",withdrawnAt:date,eventOf:grantId,
      source:"staff_verified_request",recordedBy:actor.userId,verificationRef:requestId,reasonCode:method,
    }});
    // Processing revocation and new job applications/ATS conversion write the
    // same subject row to establish a provider transaction conflict fence.
    // Marketing-only withdrawal does not change recruitment revisions.
    if(target.scope.purpose==="hiring_request_processing"||target.scope.purpose==="recruitment_processing"){
      await tables.updateRow({databaseId,tableId:target.scope.subjectType==="professional"?"professionals":"employer_leads",rowId:target.scope.subjectId,data:{revision:Math.min(2147483647,target.revision+1)},permissions:[],transactionId:tx});
    }
    await tables.updateRow({databaseId,tableId:"contact_inquiries",rowId:requestId,data:{status:"closed"},permissions:[],transactionId:tx});
    await tables.createRow({databaseId,tableId:"audit_logs",rowId:stableRowId("withdraw-audit:"+grantId),permissions:[],transactionId:tx,data:{
      actorType:"staff",actorId:actor.userId,action:"consent.withdraw",resourceType:"consent",resourceId:grantId,outcome:"allowed",correlationId:randomUUID(),occurredAt:date,
    }});
    attempted=true;
    const commit=await tables.updateTransaction({transactionId:tx,commit:true});
    if(commit.status!=="committed")throw new Error("Unconfirmed commit");
  }catch{
    if(!attempted){try{await tables.updateTransaction({transactionId:tx,rollback:true});}catch{/* TTL expiry */}}
  }
  // Reconcile committed state outside transaction; do not claim revocation on error.
  if(!withdrawalId||!grantId)return "unconfirmed" as const;
  try{
    const event=consentRow.parse(await tables.getRow({databaseId,tableId:"consent_records",rowId:withdrawalId}));
    const request=requestSchema.parse(await tables.getRow({databaseId,tableId:"contact_inquiries",rowId:requestId}));
    return event.$id===withdrawalId&&event.teamId===actor.teamId&&event.status==="withdrawn"&&event.eventOf===grantId&&event.verificationRef===requestId&&request.$id===requestId&&request.teamId===actor.teamId&&request.status==="closed"?"withdrawn" as const:"unconfirmed" as const;
  }catch{return "unconfirmed" as const;}
}

export const inquiryInput=z.strictObject({requestId:appwriteId,current:z.enum(["new","in_progress"]),target:z.enum(["in_progress","closed"]),attested:z.literal(true)}).refine(c=>c.current==="new"?c.target==="in_progress":c.target==="closed");
export type InquiryCommand=z.infer<typeof inquiryInput>;
/** Operational contact queue only. A privacy withdrawal can never be closed
 * through this generic status transition. Persist the audit with the row. */
export async function progressInquiry(db:DataAccess,actor:StaffIdentity,input:InquiryCommand){
  const parsed=inquiryInput.safeParse(input);
  if(!parsed.success)return "invalid" as const;
  if(!authorize(actor,"inquiry.update",{confirmedTeamAccess:true}))return "denied" as const;
  const {requestId,current,target}=parsed.data;
  let tx:string|undefined,attempted=false;
  const auditId=stableRowId(JSON.stringify(["inquiry-state-v1",actor.teamId,requestId,target]));
  const readOutcome=async()=>{
    const row=await readRequest(db,requestId,actor.teamId);
    if(!row||row.category==="privacy_withdrawal"||row.status!==target)return false;
    const event=await db.tables.getRow({databaseId:db.databaseId,tableId:"audit_logs",rowId:auditId});
    return event.$id===auditId&&event.resourceId===requestId&&event.actorId===actor.userId&&event.action==="inquiry."+target&&event.outcome==="allowed";
  };
  try{
    tx=(await db.tables.createTransaction({ttl:120})).$id;if(!tx)throw Error("Missing transaction");
    const row=await readRequest(db,requestId,actor.teamId,tx);
    if(!row||row.category==="privacy_withdrawal"||row.status!==current){
      await db.tables.updateTransaction({transactionId:tx,rollback:true});
      return "denied" as const;
    }
    await db.tables.updateRow({databaseId:db.databaseId,tableId:"contact_inquiries",rowId:requestId,transactionId:tx,permissions:[],data:{status:target}});
    await db.tables.createRow({databaseId:db.databaseId,tableId:"audit_logs",rowId:auditId,transactionId:tx,permissions:[],data:{actorType:"staff",actorId:actor.userId,action:"inquiry."+target,resourceType:"contact_inquiry",resourceId:requestId,outcome:"allowed",correlationId:randomUUID(),occurredAt:new Date().toISOString()}});
    attempted=true;await db.tables.updateTransaction({transactionId:tx,commit:true});
  }catch{
    if(tx&&!attempted)try{await db.tables.updateTransaction({transactionId:tx,rollback:true});}catch{/* TTL expiry */}
  }
  try{return await readOutcome()?"inquiry-updated" as const:"unconfirmed" as const;}catch{return "unconfirmed" as const;}
}

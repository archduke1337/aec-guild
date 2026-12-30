import "server-only";
import { Query } from "node-appwrite";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { appwriteId as id,type StaffIdentity } from "@/domains/identity/staff";
import { receiptPattern,stableRowId } from "@/domains/intake/plan";
import { authorize } from "@/server/authorization/policy";
import { requirementRow,orgRow,leadRow } from "@/domains/recruitment/rows";
import { readGrant } from "@/server/governance/consent-store";
import { privateRow,readPrivate,validPortal,employerReceipt } from "@/server/portals/account-scope";
import type { PortalIdentity } from "@/server/portals/session";
import type { DB } from "@/server/recruitment/data";

const date=z.iso.datetime({offset:true}),revision=z.number().int().min(1).max(2147483647);
const memberRow=privateRow.extend({organizationId:id,portalUserId:id,sourceLeadId:id,sourceRef:z.string().regex(receiptPattern),revision,status:z.enum(["active","revoked"]),verifiedBy:id,verifiedAt:date,reviewRef:z.string().min(1).max(120),revokedBy:id.nullish(),revokedAt:date.nullish()});
const privateOrg=orgRow.extend({$permissions:z.array(z.string()).length(0)});
const privateRequirement=privateRow.extend(requirementRow.shape).refine(r=>r.filledCount<=r.openings);
const privateLead=leadRow.extend({$permissions:z.array(z.string()).length(0)});
const employerProfile=z.object({$id:id,authUserId:id,kind:z.literal("employer"),$permissions:z.array(z.string()).length(0)});
export const membershipId=(teamId:string,orgId:string,uid:string)=>stableRowId(JSON.stringify(["organization-membership-v1",teamId,orgId,uid]));
export const orgAccessInput=z.discriminatedUnion("action",[
  z.strictObject({action:z.literal("grant"),organizationId:id,reference:z.string().regex(receiptPattern),reviewRef:z.string().trim().min(1).max(120),attested:z.literal("yes")}),
  z.strictObject({action:z.literal("revoke"),organizationId:id,memberId:id,revision:z.coerce.number().int().min(1).max(2147483647)}),
]);
const canManage=(actor:StaffIdentity)=>authorize(actor,"recruitment.manage",{confirmedTeamAccess:true});
function memberValid(m:z.infer<typeof memberRow>,teamId:string,orgId:string){return m.teamId===teamId&&m.organizationId===orgId&&m.$id===membershipId(teamId,orgId,m.portalUserId)&&Date.parse(m.verifiedAt)<=Date.now()&&(m.status==="active"?!m.revokedAt&&!m.revokedBy:!!m.revokedAt&&!!m.revokedBy);}
async function approvedOrg(db:DB,teamId:string,orgId:string,tx?:string){
  const p=privateOrg.safeParse(await readPrivate(db,"organizations",orgId,tx));
  return p.success&&p.data.$id===orgId&&p.data.teamId===teamId&&p.data.legitimacyStatus==="approved"&&p.data.reviewRef&&p.data.reviewedAt&&Date.parse(p.data.reviewedAt)<=Date.now()?p.data:null;
}
async function approvedSource(db:DB,teamId:string,orgId:string,reference:string,uid?:string,tx?:string){
  const source=await employerReceipt(db,teamId,reference,uid,tx);
  if(!source||!["qualified","converted"].includes(source.lead.status)||source.lead.status==="converted"&&source.lead.organizationId!==orgId)return null;
  if(source.lead.organizationId&&source.lead.organizationId!==orgId)return null;
  const profile=employerProfile.safeParse(await readPrivate(db,"portal_profiles",source.lead.portalUserId,tx));
  if(!profile.success||profile.data.$id!==source.lead.portalUserId||profile.data.authUserId!==source.lead.portalUserId)return null;
  if(await readPrivate(db,"staff_profiles",source.lead.portalUserId,tx))return null;
  if(!await readGrant(db,{teamId,subjectType:"employer_lead",subjectId:source.lead.$id,purpose:"hiring_request_processing"},tx))return null;
  return source;
}
/** No automatic email/domain membership. Staff attest verified authority for the
 * selected organization and an account-linked request. Read/revoke remain
 * possible when the release is shut; grants never infer org ownership. */
export async function changeOrganizationAccess(db:DB,actor:StaffIdentity,input:z.infer<typeof orgAccessInput>){
  if(!canManage(actor)||!orgAccessInput.safeParse(input).success)return "denied" as const;
  const {tables,databaseId}=db,teamId=actor.teamId,orgId=input.organizationId;
  let tx:string|undefined,attempted=false,memberId:string|undefined,expectedRevision:number|undefined;
  const action=input.action;
  try{
    tx=(await tables.createTransaction({ttl:120})).$id;if(!tx)throw Error("Missing transaction");
    const stop=async(result:"denied"|"conflict")=>{await tables.updateTransaction({transactionId:tx!,rollback:true});return result;};
    if(input.action==="grant"){
      const org=await approvedOrg(db,teamId,orgId,tx),source=await approvedSource(db,teamId,orgId,input.reference,undefined,tx);
      if(!org||!source)return stop("denied");
      const uid=source.lead.portalUserId;memberId=membershipId(teamId,orgId,uid);
      // Never revive a revoked grant implicitly. Explicit future re-enrollment
      // must preserve the prior verification evidence and decision history.
      if(await readPrivate(db,"organization_memberships",memberId,tx))return stop("conflict");
      const v=source.lead.revision??1;if(v>=2147483647||org.revision>=2147483647)return stop("conflict");
      expectedRevision=1;
      await tables.createRow({databaseId,tableId:"organization_memberships",rowId:memberId,permissions:[],transactionId:tx,data:{teamId,organizationId:orgId,portalUserId:uid,sourceLeadId:source.lead.$id,sourceRef:input.reference,revision:1,status:"active",verifiedBy:actor.userId,verifiedAt:new Date().toISOString(),reviewRef:input.reviewRef}});
      // Fence the approved company and source consent/lead during membership grant.
      await tables.updateRow({databaseId,tableId:"employer_leads",rowId:source.lead.$id,permissions:[],transactionId:tx,data:{revision:v+1}});
      await tables.updateRow({databaseId,tableId:"organizations",rowId:orgId,permissions:[],transactionId:tx,data:{revision:org.revision+1}});
    }else{
      memberId=input.memberId;
      const parsed=memberRow.safeParse(await readPrivate(db,"organization_memberships",memberId,tx));
      if(!parsed.success||parsed.data.$id!==memberId||!memberValid(parsed.data,teamId,orgId))return stop("denied");
      if(parsed.data.status!=="active"||parsed.data.revision!==input.revision||input.revision>=2147483647)return stop("conflict");
      expectedRevision=input.revision+1;
      await tables.updateRow({databaseId,tableId:"organization_memberships",rowId:memberId,permissions:[],transactionId:tx,data:{status:"revoked",revision:expectedRevision,revokedBy:actor.userId,revokedAt:new Date().toISOString()}});
    }
    await tables.createRow({databaseId,tableId:"audit_logs",rowId:stableRowId("org-membership:"+memberId+":"+expectedRevision),permissions:[],transactionId:tx,data:{actorType:"staff",actorId:actor.userId,action:"organization.access."+action,resourceType:"organization_membership",resourceId:memberId,outcome:"allowed",correlationId:randomUUID(),occurredAt:new Date().toISOString()}});
    attempted=true;await tables.updateTransaction({transactionId:tx,commit:true});
  }catch{if(tx&&!attempted)try{await tables.updateTransaction({transactionId:tx,rollback:true});}catch{/* TTL */}}
  if(!attempted||!memberId||!expectedRevision)return "unconfirmed" as const;
  try{
    const m=memberRow.safeParse(await readPrivate(db,"organization_memberships",memberId));
    return m.success&&m.data.$id===memberId&&memberValid(m.data,teamId,orgId)&&m.data.revision===expectedRevision&&(input.action==="grant"?m.data.status==="active"&&m.data.verifiedBy===actor.userId&&m.data.reviewRef===input.reviewRef&&m.data.sourceRef===input.reference:m.data.status==="revoked"&&m.data.revokedBy===actor.userId)?"saved" as const:"unconfirmed" as const;
  }catch{return "unconfirmed" as const;}
}
export async function organizationAccessRegister(db:DB,actor:StaffIdentity,orgId:string){
  if(!canManage(actor)||!id.safeParse(orgId).success)return null;
  const org=privateOrg.safeParse(await readPrivate(db,"organizations",orgId));
  if(!org.success||org.data.$id!==orgId||org.data.teamId!==actor.teamId)return null;
  const result=await db.tables.listRows({databaseId:db.databaseId,tableId:"organization_memberships",queries:[Query.equal("teamId",actor.teamId),Query.equal("organizationId",orgId),Query.limit(50)],total:true,ttl:0});
  const members=result.rows.flatMap(row=>{const m=memberRow.safeParse(row);return m.success&&memberValid(m.data,actor.teamId,orgId)?[{id:m.data.$id,reference:m.data.sourceRef,status:m.data.status,revision:m.data.revision,reviewRef:m.data.reviewRef}]:[];});
  return {name:org.data.legalDisplayName,approved:org.data.legitimacyStatus==="approved",members,truncated:result.total>result.rows.length};
}
/** Read-only external projection. No candidate list, CV, contact, commercial
 * terms, staff data, verification notes, or internal IDs in returned DTO. */
export async function employerOrganizations(db:DB,actor:PortalIdentity,teamId:string){
  if(!validPortal(actor,"employer"))return [];
  const result=await db.tables.listRows({databaseId:db.databaseId,tableId:"organization_memberships",queries:[Query.equal("teamId",teamId),Query.equal("portalUserId",actor.userId),Query.equal("status","active"),Query.limit(20)],total:true,ttl:0});
  if(result.total!==result.rows.length)throw Error("Organization access list incomplete");
  const output:{name:string;mandates:{title:string;status:string;openings:number}[]}[]=[];
  for(const raw of result.rows){
    const p=memberRow.safeParse(raw);if(!p.success)continue;const m=p.data;
    if(m.portalUserId!==actor.userId||m.status!=="active"||!memberValid(m,teamId,m.organizationId))continue;
    const org=await approvedOrg(db,teamId,m.organizationId),source=await approvedSource(db,teamId,m.organizationId,m.sourceRef,actor.userId);
    if(!org||!source||source.lead.$id!==m.sourceLeadId)continue;
    const rows=await db.tables.listRows({databaseId:db.databaseId,tableId:"hiring_requirements",queries:[Query.equal("teamId",teamId),Query.equal("organizationId",org.$id),Query.limit(25)],total:true,ttl:0});
    if(rows.total!==rows.rows.length)throw Error("Mandate access list incomplete");
    const mandates:{title:string;status:string;openings:number}[]=[];
    for(const raw of rows.rows){
      const r=privateRequirement.safeParse(raw);if(!r.success)continue;const req=r.data;
      if(req.organizationId!==org.$id||req.teamId!==teamId||req.ownerId!==org.ownerId||!(req.status==="active"||req.status==="on_hold"||req.status==="closed"||req.status==="filled"))continue;
      const l=privateLead.safeParse(await readPrivate(db,"employer_leads",req.employerLeadId));
      if(!l.success||l.data.$id!==req.employerLeadId||l.data.teamId!==teamId||l.data.ownerId!==req.ownerId||l.data.status!=="converted"||l.data.organizationId!==org.$id||l.data.convertedRequirementId!==req.$id||!req.agreementRef||!req.activatedAt||!await readGrant(db,{teamId,subjectType:"employer_lead",subjectId:req.employerLeadId,purpose:"hiring_request_processing"}))continue;
      mandates.push({title:req.title,status:req.status,openings:req.openings});
    }
    output.push({name:org.legalDisplayName,mandates});
  }
  return output;
}

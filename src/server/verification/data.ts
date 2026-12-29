import "server-only";
import {Query} from "node-appwrite";
import {z} from "zod";
import {currentStaff} from "@/server/auth/session";
import {createRuntimeClient} from "@/server/appwrite/clients";
import {getVerificationConfig} from "@/config/verification-env";
import {authorize} from "@/server/authorization/policy";
import {appwriteId as id,type StaffIdentity} from "@/domains/identity/staff";
import {Data,check,type DB,Rejected} from "@/server/recruitment/data";
import {readGrant} from "@/server/governance/consent-store";
import {stableRowId} from "@/domains/intake/plan";
import {checkRow,documentRow,type VerificationCheck} from "@/domains/verification/rows";
import {professionalStates} from "@/domains/recruitment/contracts";
import {eligibleMemberIds} from "@/server/recruitment/access";
import {staffProfileSchema} from "@/domains/identity/staff";
const minimalCandidate=z.object({$id:id,teamId:id,fullName:z.string().min(1).max(120),status:z.enum(professionalStates),disciplineId:z.string(),revision:z.number().int().min(1).max(2147483647).nullish()});
const scopeRow=z.object({$id:id,teamId:id,subjectType:z.literal("professional"),subjectId:id,purpose:z.literal("verification_processing"),scopeRef:id,policyVersion:z.string(),status:z.enum(["granted","withdrawn"]),grantedAt:z.iso.datetime({offset:true}).nullish(),withdrawnAt:z.iso.datetime({offset:true}).nullish(),eventOf:id.nullish(),recordedBy:id.nullish()});
export const checkIdFor=(team:string,op:string)=>stableRowId("verification:"+team+":"+op);
export const consentIdFor=(checkId:string)=>stableRowId("verification-consent:"+checkId);
export const documentIdFor=(checkId:string)=>stableRowId("verification-document:"+checkId);
export function verificationScope(actor:StaffIdentity,action:"verification.read"|"verification.assign"|"verification.review"|"verification.complete"|"evidence.read",row:{teamId:string;assignedVerifierId?:string},active=false,evidenceApproved=false){
  return row.teamId===actor.teamId&&authorize(actor,action,{confirmedTeamAccess:true,assignedTo:row.assignedVerifierId,consentValid:active,evidenceApproved,evidenceClass:"verification"});
}
export async function verificationActor(){
  const config=getVerificationConfig(process.env),session=config?await currentStaff():null;
  if(!config||session?.status!=="authenticated"||session.actor.teamId!==config.teamId||!session.actor.roles.some(r=>r==="manager"||r==="verifier"))return null;
  return {actor:session.actor,config,db:createRuntimeClient()};
}
export async function eligibleVerifiers(actor:StaffIdentity,config:{APP_BASE_URL:string},db:DB){
  const ids=(await eligibleMemberIds(actor,config,["verifier"])).filter(id=>id!==actor.userId);
  if(!ids.length)return [];
  const result=await db.tables.listRows({databaseId:db.databaseId,tableId:"staff_profiles",queries:[Query.equal("teamId",actor.teamId),Query.equal("authUserId",ids),Query.equal("active",true),Query.limit(100)],total:true,ttl:0});
  if(result.total!==result.rows.length)return [];
  return result.rows.map(row=>staffProfileSchema.parse(row)).filter(p=>p.teamId===actor.teamId&&p.$id===p.authUserId&&p.active&&ids.includes(p.$id)).map(p=>({id:p.$id,name:p.displayName}));
}
export class VerificationData extends Data {
  constructor(db:DB,actor:StaffIdentity,tx?:string){super(db,actor,tx);}
  async record(id:string){
    const row=await this.get("verification_checks",id,checkRow);
    check(verificationScope(this.actor,"verification.read",row)&&row.assignedBy!==row.assignedVerifierId&&row.consentRecordId===consentIdFor(id)&&Date.parse(row.createdAt)<Date.parse(row.expiresAt));
    return row;
  }
  async candidateFacts(id:string){
    let raw;try{raw=await this.db.tables.getRow({databaseId:this.db.databaseId,tableId:"professionals",rowId:id,queries:[Query.select(["$id","teamId","fullName","status","disciplineId","revision"])],...this.params()});}catch(e){if(e&&typeof e==="object"&&"code" in e&&e.code===404)throw new Rejected("denied");throw e;}
    const parsed=minimalCandidate.safeParse(raw);check(parsed.success&&parsed.data.$id===id&&parsed.data.teamId===this.actor.teamId);const row=parsed.data;
    return {row,active:!!await readGrant(this.db,{teamId:this.actor.teamId,subjectType:"professional",subjectId:id,purpose:"recruitment_processing"},this.tx)&&["reviewed","active"].includes(row.status)};
  }
  async scopedGrant(row:VerificationCheck){
    if(row.consentRecordId!==consentIdFor(row.$id)||row.assignedBy===row.assignedVerifierId)return null;
    const result=await this.db.tables.listRows({databaseId:this.db.databaseId,tableId:"consent_records",queries:[Query.equal("teamId",row.teamId),Query.equal("subjectId",row.professionalId),Query.equal("purpose","verification_processing"),Query.equal("scopeRef",row.$id),Query.limit(3)],total:true,ttl:0,...this.params()});
    if(result.total!==1||result.rows.length!==1)return null;
    const parsed=scopeRow.safeParse(result.rows[0]);
    if(!parsed.success)return null;
    const g=parsed.data;
    return g.$id===row.consentRecordId&&g.teamId===row.teamId&&g.subjectId===row.professionalId&&g.scopeRef===row.$id&&g.policyVersion===row.policyVersion&&g.recordedBy===row.assignedBy&&g.status==="granted"&&!!g.grantedAt&&Date.parse(g.grantedAt)<=Date.parse(row.createdAt)&&!g.withdrawnAt&&!g.eventOf?g:null;
  }
  async active(row:VerificationCheck,now:number,policyVersion:string){
    const candidate=await this.candidateFacts(row.professionalId),grant=await this.scopedGrant(row);
    return {candidate:candidate.row,allowed:candidate.active&&!!grant&&row.policyVersion===policyVersion&&Date.parse(row.createdAt)<=now&&Date.parse(row.expiresAt)>now&&row.status!=="revoked"&&!row.revokedAt};
  }
  async document(row:VerificationCheck){
    check(row.evidenceDocumentId===documentIdFor(row.$id));
    const doc=await this.get("documents",row.evidenceDocumentId,documentRow);
    check(doc.checkId===row.$id&&doc.ownerId===row.$id&&doc.uploadedBy===row.assignedVerifierId&&doc.fileId===doc.$id&&!doc.deletedAt);
    return doc;
  }
  async fenceCandidate(candidate:{revision?:number|null;$id:string}){
    const revision=candidate.revision??1;check(revision<2147483647,"conflict");
    await this.patch("professionals",candidate.$id,{revision:revision+1});
  }
}

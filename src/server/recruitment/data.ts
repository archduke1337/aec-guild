import "server-only";
import { Query,type TablesDB } from "node-appwrite";
import { z } from "zod";
import { appwriteId,type StaffIdentity } from "@/domains/identity/staff";
import { leadRow,candidateRow,orgRow,requirementRow,submissionRow,shareRow,interviewRow,followupRow } from "@/domains/recruitment/rows";
import { readGrant } from "@/server/governance/consent-store";
import { providerCode } from "@/server/auth/resolve";
import { stableRowId,portalProfessionalId } from "@/domains/intake/plan";
import { shareFields } from "@/domains/recruitment/contracts";
import { inScope,isManager } from "./access";
export type DB={tables:TablesDB;databaseId:string};
export class Rejected extends Error{
  constructor(readonly code:"denied"|"conflict"|"invalid"|"blocked"){super(code);}
}
// Named declaration needed for TypeScript assertions at call sites.
export function check(fact:unknown,code:Rejected["code"]="denied"):asserts fact{if(!fact)throw new Rejected(code);}
export class Data{
  constructor(readonly db:DB,readonly actor:StaffIdentity,readonly tx?:string){}
  // Appwrite documents conflicts on affected rows, not arbitrary reads.
  // Fence consent/ownership/mandate/submission dependencies before committing.
  private readonly dependencies=new Map<string,{tableId:string;id:string;revision:number}>();
  private readonly written=new Set<string>();
  params(){return this.tx?{transactionId:this.tx}:{};}
  async fenceReads(){
    for(const [key,row] of this.dependencies){
      if(this.written.has(key))continue;
      check(row.revision<2147483647,"conflict");
      await this.patch(row.tableId,row.id,{revision:row.revision+1});
    }
  }
  async get<T extends {$id:string;teamId:string}>(tableId:string,rowId:string,schema:z.ZodType<T>,fields?:string[]){
    check(appwriteId.safeParse(rowId).success);
    let raw;try{raw=await this.db.tables.getRow({databaseId:this.db.databaseId,tableId,rowId,...(fields?{queries:[Query.select(fields)]}:{}),...this.params()});}
    catch(error){if(providerCode(error)===404)throw new Rejected("denied");throw error;}
    const parsed=schema.safeParse(raw);check(parsed.success&&parsed.data.$id===rowId&&parsed.data.teamId===this.actor.teamId);
    if(this.tx&&["employer_leads","professionals","hiring_requirements","candidate_submissions","profile_shares"].includes(tableId)){
      const revision=("revision" in parsed.data?parsed.data.revision:null)??1;
      check(typeof revision==="number"&&Number.isInteger(revision)&&revision>=1,"conflict");
      const key=tableId+":"+rowId;
      if(!this.dependencies.has(key))this.dependencies.set(key,{tableId,id:rowId,revision});
    }
    return parsed.data;
  }
  scope(row:{teamId:string;ownerId?:string|null}){check(inScope(this.actor,row));}
  async lead(id:string){
    const row=await this.get("employer_leads",id,leadRow);this.scope(row);
    check(await readGrant(this.db,{teamId:this.actor.teamId,subjectType:"employer_lead",subjectId:id,purpose:"hiring_request_processing"},this.tx),"blocked");
    return row;
  }
  async candidate(id:string){
    const row=await this.get("professionals",id,candidateRow);this.scope(row);
    check(await readGrant(this.db,{teamId:this.actor.teamId,subjectType:"professional",subjectId:id,purpose:"recruitment_processing"},this.tx),"blocked");
    return row;
  }
  /** Purpose-limited candidate projection for an already authorized, linked
   * application/submission. Guest records still require normal assignment.
   * This is NOT a candidate directory or arbitrary cross-owner lookup.
   */
  async candidateForWorkflow(id:string,resource:{teamId:string;ownerId:string}){
    this.scope(resource);
    const row=await this.get("professionals",id,candidateRow);
    if(row.portalUserId)check(portalProfessionalId(row.teamId,row.portalUserId)===id);
    else this.scope(row);
    check(await readGrant(this.db,{teamId:this.actor.teamId,subjectType:"professional",subjectId:id,purpose:"recruitment_processing"},this.tx),"blocked");
    return row;
  }
  async requirement(id:string){
    const row=await this.get("hiring_requirements",id,requirementRow);this.scope(row);
    const lead=await this.lead(row.employerLeadId),org=await this.get("organizations",row.organizationId,orgRow);this.scope(org);
    check(lead.convertedRequirementId===row.$id&&lead.organizationId===row.organizationId&&lead.status==="converted"&&lead.ownerId===row.ownerId&&org.ownerId===row.ownerId);
    return {row,lead,org};
  }
  async submission(id:string){
    const row=await this.get("candidate_submissions",id,submissionRow);this.scope(row);
    const {row:requirement,org}=await this.requirement(row.requirementId);
    check(row.ownerId===requirement.ownerId&&row.$id===stableRowId("submission:"+row.requirementId+":"+row.professionalId));
    const candidate=await this.candidateForWorkflow(row.professionalId,row);
    return {row,requirement,org,candidate};
  }
  async share(s:Awaited<ReturnType<Data["submission"]>>){
    const id=stableRowId("share:"+s.row.$id);
    const share=await this.get("profile_shares",id,shareRow);
    check(share.submissionId===s.row.$id&&share.professionalId===s.candidate.$id&&share.requirementId===s.requirement.$id&&share.organizationId===s.org.$id&&share.allowedFields===shareFields&&share.consentRecordId===s.row.consentRecordId&&share.consentRecordId===stableRowId("introduction-consent:"+s.row.$id));
    return share;
  }
  /** Privacy-only path: withdrawal is valid after hire, expiry, or general
   * processing withdrawal. Read opaque linkage metadata, never profile data. */
  async withdrawableIntroduction(id:string){
    check(isManager(this.actor));
    const subSchema=submissionRow.pick({$id:true,teamId:true,revision:true,requirementId:true,professionalId:true,consentRecordId:true,stage:true});
    const s=await this.get("candidate_submissions",id,subSchema,["$id","teamId","revision","requirementId","professionalId","consentRecordId","stage"]);
    const consent=stableRowId("introduction-consent:"+id);
    check(s.$id===stableRowId("submission:"+s.requirementId+":"+s.professionalId)&&s.consentRecordId===consent);
    const shareSchema=shareRow.pick({$id:true,teamId:true,revision:true,requirementId:true,professionalId:true,organizationId:true,submissionId:true,consentRecordId:true,policyVersion:true,status:true,expiresAt:true,revokedAt:true,approvedBy:true});
    const share=await this.get("profile_shares",stableRowId("share:"+id),shareSchema,["$id","teamId","revision","requirementId","professionalId","organizationId","submissionId","consentRecordId","policyVersion","status","expiresAt","revokedAt","approvedBy"]);
    check(share.submissionId===id&&share.requirementId===s.requirementId&&share.professionalId===s.professionalId&&share.consentRecordId===consent&&share.status!=="revoked"&&!share.revokedAt,"blocked");
    const result=await this.db.tables.listRows({databaseId:this.db.databaseId,tableId:"consent_records",queries:[Query.equal("teamId",s.teamId),Query.equal("subjectId",s.professionalId),Query.equal("purpose","employer_introduction"),Query.equal("scopeRef",s.requirementId),Query.limit(2),Query.select(["$id","teamId","subjectType","subjectId","purpose","scopeRef","policyVersion","status","grantedAt","withdrawnAt","eventOf","recordedBy"])],total:true,ttl:0,...this.params()});
    const g=result.rows[0];
    check(result.total===1&&result.rows.length===1&&g.$id===consent&&g.teamId===s.teamId&&g.subjectType==="professional"&&g.subjectId===s.professionalId&&g.purpose==="employer_introduction"&&g.scopeRef===s.requirementId&&g.policyVersion===share.policyVersion&&g.recordedBy===share.approvedBy&&g.status==="granted"&&Number.isFinite(Date.parse(g.grantedAt))&&Date.parse(g.grantedAt)<=Date.now()&&!g.withdrawnAt&&!g.eventOf,"blocked");
    return {row:s,share};
  }
  async activeShare(s:Awaited<ReturnType<Data["submission"]>>,now:number,alreadyShared=false,policyVersion?:string){
    const share=await this.share(s);
    check((alreadyShared?share.status==="shared":share.status==="approved")&&!share.revokedAt&&Date.parse(share.expiresAt)>now&&(!policyVersion||share.policyVersion===policyVersion),"blocked");
    const result=await this.db.tables.listRows({databaseId:this.db.databaseId,tableId:"consent_records",queries:[Query.equal("teamId",this.actor.teamId),Query.equal("subjectId",s.candidate.$id),Query.equal("purpose","employer_introduction"),Query.equal("scopeRef",s.requirement.$id),Query.limit(10)],total:true,ttl:0,...this.params()});
    check(result.total===result.rows.length,"blocked");
    const ledger=result.rows;
    check(ledger.length===1&&ledger[0].$id===share.consentRecordId&&ledger[0].teamId===this.actor.teamId&&ledger[0].subjectType==="professional"&&ledger[0].subjectId===s.candidate.$id&&ledger[0].purpose==="employer_introduction"&&ledger[0].scopeRef===s.requirement.$id&&ledger[0].policyVersion===share.policyVersion&&ledger[0].recordedBy===share.approvedBy&&ledger[0].status==="granted"&&Number.isFinite(Date.parse(ledger[0].grantedAt))&&Date.parse(ledger[0].grantedAt)<=now&&!ledger[0].withdrawnAt&&!ledger[0].eventOf,"blocked");
    return share;
  }
  async interview(id:string){
    const row=await this.get("interviews",id,interviewRow);this.scope(row);
    const submission=await this.submission(row.submissionId);
    check(row.requirementId===submission.requirement.$id&&row.ownerId===submission.row.ownerId);
    return {row,submission};
  }
  async entity(type:string,id:string){
    if(type==="employer_lead")return this.lead(id);
    if(type==="professional")return this.candidate(id);
    if(type==="hiring_requirement")return (await this.requirement(id)).row;
    if(type==="candidate_submission")return (await this.submission(id)).row;
    throw new Rejected("denied");
  }
  async followup(id:string){
    const row=await this.get("follow_ups",id,followupRow);
    this.scope({teamId:row.teamId,ownerId:row.assignedTo});
    const parent=await this.entity(row.entityType,row.entityId);
    check(parent.ownerId===row.assignedTo||(isManager(this.actor)&&row.status!=="open"));
    return row;
  }
  async create(tableId:string,rowId:string,data:Record<string,unknown>){
    if(!this.tx)throw Error("Mutation outside transaction");
    await this.db.tables.createRow({databaseId:this.db.databaseId,tableId,rowId,data,permissions:[],...this.params()});
  }
  async patch(tableId:string,rowId:string,data:Record<string,unknown>){
    if(!this.tx)throw Error("Mutation outside transaction");
    await this.db.tables.updateRow({databaseId:this.db.databaseId,tableId,rowId,data,permissions:[],...this.params()});
    this.written.add(tableId+":"+rowId);
  }
}

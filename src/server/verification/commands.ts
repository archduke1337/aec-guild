import "server-only";
import {createHmac,randomUUID} from "node:crypto";
import {Query} from "node-appwrite";
import {type StaffIdentity,staffProfileSchema} from "@/domains/identity/staff";
import {validMethod,type VerificationCommand} from "@/domains/verification/contracts";
import {checkRow,effectiveStatus} from "@/domains/verification/rows";
import {isClean} from "@/domains/verification/evidence";
import {validFuture,canonicalDate} from "@/domains/recruitment/contracts";
import {eventRow} from "@/domains/recruitment/rows";
import {stableRowId} from "@/domains/intake/plan";
import {getEvidenceConfig,type VerificationConfig,type EvidenceConfig} from "@/config/verification-env";
import {check,Rejected,type DB} from "@/server/recruitment/data";
import {providerCode} from "@/server/auth/resolve";
import {VerificationData,checkIdFor,consentIdFor,verificationActor,verificationScope,eligibleVerifiers} from "./data";
type Result={kind:"saved"|"replayed"|"denied"|"conflict"|"blocked"|"invalid"|"unconfirmed"};
const version=(row:{revision?:number|null},value:number)=>check((row.revision??1)===value&&value<2147483647,"conflict");
async function perform(data:VerificationData,actor:StaffIdentity,cfg:VerificationConfig,c:VerificationCommand,eligible:string[],now:number,evidence?:EvidenceConfig|null){
  const date=new Date(now).toISOString();
  if(c.action==="create_check"){
    check(verificationScope(actor,"verification.assign",{teamId:actor.teamId}));
    const {row:candidate,active}=await data.candidateFacts(c.id);version(candidate,c.revision);check(active&&candidate.status!=="new"&&validFuture(c.expiresAt,now,90),"blocked");
    check(c.assignee!==actor.userId&&eligible.includes(c.assignee));
    const profile=await data.get("staff_profiles",c.assignee,staffProfileSchema);check(profile.active&&profile.authUserId===profile.$id);
    const existing=await data.db.tables.listRows({databaseId:data.db.databaseId,tableId:"verification_checks",queries:[Query.equal("teamId",actor.teamId),Query.equal("professionalId",c.id),Query.equal("type",c.type),Query.limit(100)],total:true,ttl:0,...data.params()});
    check(existing.total===existing.rows.length,"blocked");
    for(const raw of existing.rows){const row=checkRow.parse(raw);check(row.teamId===actor.teamId&&row.professionalId===c.id&&row.type===c.type);check(!["pending","reviewing","verified"].includes(effectiveStatus(row,now)),"conflict");}
    const id=checkIdFor(actor.teamId,c.op),consent=consentIdFor(id);
    await data.create("verification_checks",id,{teamId:actor.teamId,professionalId:c.id,assignedVerifierId:c.assignee,assignedBy:actor.userId,type:c.type,status:"pending",revision:1,consentRecordId:consent,consentRef:c.consentRef,policyVersion:cfg.AEC_VERIFICATION_POLICY_VERSION,createdAt:date,expiresAt:canonicalDate(c.expiresAt)});
    await data.create("consent_records",consent,{teamId:actor.teamId,subjectType:"professional",subjectId:c.id,purpose:"verification_processing",scopeRef:id,policyVersion:cfg.AEC_VERIFICATION_POLICY_VERSION,status:"granted",grantedAt:date,source:"staff_verified_specific_consent",recordedBy:actor.userId,verificationRef:id,reasonCode:"specific_verification_consent"});
    await data.fenceCandidate(candidate);return {id,toState:"pending"};
  }
  const row=await data.record(c.id);version(row,c.revision);
  if(c.action==="withdraw_check_consent"||c.action==="revoke_check"){
    check(verificationScope(actor,"verification.assign",row));
    if(c.action==="withdraw_check_consent"){
      const grant=await data.scopedGrant(row);check(grant,"blocked");
      await data.create("consent_records",stableRowId("withdrawal:"+grant.$id),{teamId:actor.teamId,subjectType:"professional",subjectId:row.professionalId,purpose:"verification_processing",scopeRef:row.$id,policyVersion:row.policyVersion,status:"withdrawn",withdrawnAt:date,eventOf:grant.$id,source:"staff_verified_request",recordedBy:actor.userId,verificationRef:c.reference,reasonCode:"specific_verification_withdrawal"});
    }else check(row.status!=="revoked","invalid");
    // Still allow verified withdrawal/correction after completion, expiry or general withdrawal.
    await data.patch("verification_checks",row.$id,{status:"revoked",revokedAt:date,revocationRef:c.reference,revision:row.revision+1});
    return {id:row.$id,fromState:row.status,toState:"revoked",reason:c.action==="revoke_check"?c.reason:"Specific consent withdrawn"};
  }
  const {candidate,allowed}=await data.active(row,now,cfg.AEC_VERIFICATION_POLICY_VERSION);
  check(verificationScope(actor,"verification.review",row,allowed)&&actor.userId!==row.assignedBy,"blocked");
  if(c.action==="start_check"){
    check(row.status==="pending","invalid");await data.patch("verification_checks",row.$id,{status:"reviewing",startedAt:date,revision:row.revision+1});await data.fenceCandidate(candidate);
    return {id:row.$id,fromState:"pending",toState:"reviewing"};
  }
  check(row.status==="reviewing"&&validMethod(row.type,c.method,c.target),"invalid");
  if(row.evidenceDocumentId&&c.target!=="inconclusive"){
    const doc=await data.document(row);check(evidence&&doc.bucketId===evidence.APPWRITE_VERIFICATION_BUCKET_ID&&isClean(doc,evidence.AEC_EVIDENCE_SCAN_SECRET),"blocked");
    // Fence against concurrent document/scan state changes.
    check(doc.revision<2147483647,"conflict");await data.patch("documents",doc.$id,{revision:doc.revision+1});
  }
  check(verificationScope(actor,"verification.complete",row,allowed,true));
  await data.patch("verification_checks",row.$id,{status:c.target,method:c.method,evidenceRef:c.evidenceRef,outcomeReason:c.reason,reviewerId:actor.userId,completedAt:date,revision:row.revision+1});
  await data.fenceCandidate(candidate);
  return {id:row.$id,fromState:"reviewing",toState:c.target};
}
export async function executeVerification(db:DB,actor:StaffIdentity,cfg:VerificationConfig,c:VerificationCommand,eligible:string[]=[],now=Date.now(),evidence?:EvidenceConfig|null):Promise<Result>{
  if(!actor.active||actor.teamId!==cfg.teamId||!actor.roles.some(r=>r==="manager"||r==="verifier"))return {kind:"denied"};
  const eventId=stableRowId("verification-op:"+actor.teamId+":"+c.op),fingerprint=createHmac("sha256",cfg.AEC_VERIFICATION_HMAC_SECRET).update(JSON.stringify(Object.entries(c).sort(([a],[b])=>a.localeCompare(b)))).digest("hex");
  async function receipt():Promise<Result|null>{
    try{const raw=await db.tables.getRow({databaseId:db.databaseId,tableId:"recruitment_events",rowId:eventId}),r=eventRow.safeParse(raw);return r.success&&r.data.$id===eventId&&r.data.teamId===actor.teamId&&r.data.actorId===actor.userId&&r.data.action==="verification."+c.action&&r.data.operationKey===c.op&&r.data.fingerprint===fingerprint?{kind:"replayed"}:{kind:"conflict"};}
    catch(e){if(providerCode(e)===404)return null;throw e;}
  }
  try{
    const prior=await receipt();if(prior)return prior;
    const tx=(await db.tables.createTransaction({ttl:120})).$id;check(tx,"blocked");let attempted=false;
    try{
      const data=new VerificationData(db,actor,tx),result=await perform(data,actor,cfg,c,eligible,now,evidence),date=new Date(now).toISOString();
      await data.create("recruitment_events",eventId,{teamId:actor.teamId,actorId:actor.userId,action:"verification."+c.action,entityType:"verification_check",entityId:result.id,operationKey:c.op,fingerprint,occurredAt:date,toState:result.toState,...("fromState" in result?{fromState:result.fromState}:{}),...("reason" in result?{reason:result.reason}:{})});
      await data.create("audit_logs",stableRowId("audit:"+eventId),{actorType:"staff",actorId:actor.userId,action:"verification."+c.action,resourceType:"verification_check",resourceId:result.id,outcome:"allowed",occurredAt:date,correlationId:randomUUID()});
      attempted=true;const commit=await db.tables.updateTransaction({transactionId:tx,commit:true});if(commit.status!=="committed")throw Error("Unconfirmed");
    }catch(e){if(!attempted)try{await db.tables.updateTransaction({transactionId:tx,rollback:true});}catch{/* TTL */}
      const prior=await receipt();if(prior)return prior;
      if(e instanceof Rejected)return {kind:e.code};if(providerCode(e)===409)return {kind:"conflict"};return {kind:"unconfirmed"};
    }
    const actual=await receipt();return actual?.kind==="replayed"?{kind:"saved"}:actual??{kind:"unconfirmed"};
  }catch{return {kind:"unconfirmed"};}
}
export async function runVerification(c:VerificationCommand){
  const ctx=await verificationActor();if(!ctx)return {kind:"denied" as const};
  const eligible=c.action==="create_check"?(await eligibleVerifiers(ctx.actor,ctx.config,ctx.db)).map(s=>s.id):[];
  return executeVerification(ctx.db,ctx.actor,ctx.config,c,eligible,Date.now(),getEvidenceConfig(process.env));
}

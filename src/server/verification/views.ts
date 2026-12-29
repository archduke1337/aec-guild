import "server-only";
import {Query} from "node-appwrite";
import {currentStaff} from "@/server/auth/session";
import {createRuntimeClient} from "@/server/appwrite/clients";
import {getVerificationConfig,getEvidenceConfig} from "@/config/verification-env";
import {Data,Rejected} from "@/server/recruitment/data";
import {checkRow,effectiveStatus,type VerificationCheck} from "@/domains/verification/rows";
import {validMethod} from "@/domains/verification/contracts";
import {isClean} from "@/domains/verification/evidence";
import {audit} from "@/server/security/audit";
import {VerificationData,verificationActor,verificationScope,eligibleVerifiers} from "./data";
const pageNumber=(n:number)=>Number.isInteger(n)&&n>=1&&n<=100?n:1;
async function conceal<T>(f:()=>Promise<T>){try{return await f();}catch(e){if(e instanceof Rejected)return null;throw e;}}
async function displayStatus(data:VerificationData,row:VerificationCheck,allowed:boolean,now:number){
  const status=effectiveStatus(row,now);if(!allowed&&["pending","reviewing","verified","failed","inconclusive"].includes(status))return "restricted";
  if(status==="verified"||status==="failed"){
    if(!row.completedAt||!row.startedAt||Date.parse(row.completedAt)<Date.parse(row.startedAt)||Date.parse(row.completedAt)>now||Date.parse(row.completedAt)>=Date.parse(row.expiresAt)||row.reviewerId!==row.assignedVerifierId||!row.method||!row.evidenceRef||!validMethod(row.type,row.method,status))return "unconfirmed";
    if(row.evidenceDocumentId){
      const cfg=getEvidenceConfig(process.env),doc=await conceal(()=>data.document(row));
      if(!cfg||!doc||doc.bucketId!==cfg.APPWRITE_VERIFICATION_BUCKET_ID||!isClean(doc,cfg.AEC_EVIDENCE_SCAN_SECRET))return "unconfirmed";
    }
  }
  return status;
}
export async function listChecks(page:number){
  const ctx=await verificationActor();if(!ctx)return null;
  const {actor,db,config}=ctx,data=new VerificationData(db,actor),p=pageNumber(page),manager=actor.roles.includes("manager"),now=Date.now();
  const result=await db.tables.listRows({databaseId:db.databaseId,tableId:"verification_checks",queries:[Query.equal("teamId",actor.teamId),...(!manager?[Query.equal("assignedVerifierId",actor.userId)]:[]),Query.limit(15),Query.offset((p-1)*15),Query.orderDesc("createdAt")],total:false,ttl:0});
  const rows=await Promise.all(result.rows.map(raw=>conceal(async()=>{
    const parsed=checkRow.safeParse(raw);if(!parsed.success)return null;const row=await data.record(parsed.data.$id),active=await data.active(row,now,config.AEC_VERIFICATION_POLICY_VERSION);
    if(!manager&&!active.allowed)return null;
    return {id:row.$id,type:row.type,status:await displayStatus(data,row,active.allowed,now),candidate:active.allowed?active.candidate.fullName:"Restricted candidate",expiresAt:row.expiresAt};
  })));
  await audit({actorId:actor.userId,action:"verification.read",resourceType:"verification_check",outcome:"allowed"});
  return {rows:rows.filter(r=>r!==null),page:p,hasNext:result.rows.length===15&&p<100};
}
export async function getCheck(id:string){
  const ctx=await verificationActor();if(!ctx)return null;
  return conceal(async()=>{
    const {actor,db,config}=ctx,data=new VerificationData(db,actor),row=await data.record(id),now=Date.now(),manager=actor.roles.includes("manager"),active=await data.active(row,now,config.AEC_VERIFICATION_POLICY_VERSION);
    if(!manager&&!active.allowed)return null;
    const verifier=verificationScope(actor,"verification.review",row,active.allowed),cfg=getEvidenceConfig(process.env);
    let scanStatus:string|null=null,canDownload=false;
    // Manager without assigned verifier role sees no file metadata, evidence reference or review notes.
    if(verifier&&row.evidenceDocumentId){const doc=await data.document(row);scanStatus=doc.scanStatus;canDownload=!!cfg&&doc.bucketId===cfg.APPWRITE_VERIFICATION_BUCKET_ID&&isClean(doc,cfg.AEC_EVIDENCE_SCAN_SECRET);}
    const status=await displayStatus(data,row,active.allowed,now);
    await audit({actorId:actor.userId,action:"verification.read",resourceType:"verification_check",resourceId:id,outcome:"allowed"});
    return {id,revision:row.revision,type:row.type,status,storedStatus:row.status,candidate:active.allowed?active.candidate.fullName:"Restricted candidate",discipline:active.allowed?active.candidate.disciplineId:null,expiresAt:row.expiresAt,completedAt:row.completedAt??null,manager,verifier,canWithdraw:manager&&!!await data.scopedGrant(row),canRevoke:manager&&row.status!=="revoked",canUpload:verifier&&row.status==="reviewing"&&!!cfg&&(!scanStatus||scanStatus==="pending_upload"),scanStatus,canDownload,method:verifier?row.method??null:null,evidenceRef:verifier?row.evidenceRef??null:null,reason:verifier?row.outcomeReason??null:null};
  });
}
export async function candidateChecks(id:string){
  const config=getVerificationConfig(process.env),session=config?await currentStaff():null;if(!config||session?.status!=="authenticated"||session.actor.teamId!==config.teamId)return null;
  const actor=session.actor,db=createRuntimeClient(),manager=actor.roles.includes("manager"),data=new VerificationData(db,actor);
  return conceal(async()=>{
    const candidate=await new Data(db,actor).candidate(id);
    const result=await db.tables.listRows({databaseId:db.databaseId,tableId:"verification_checks",queries:[Query.equal("teamId",actor.teamId),Query.equal("professionalId",id),Query.limit(30),Query.orderDesc("createdAt")],total:false,ttl:0});
    const rows=await Promise.all(result.rows.map(async raw=>{
      const parsed=checkRow.safeParse(raw);if(!parsed.success)return null;const row=parsed.data;
      if(row.teamId!==actor.teamId||row.professionalId!==id||row.assignedBy===row.assignedVerifierId)return null;
      const active=await data.active(row,Date.now(),config.AEC_VERIFICATION_POLICY_VERSION),status=await displayStatus(data,row,active.allowed,Date.now());
      if(!manager&&!(active.allowed&&status==="verified"))return null;
      return {id:row.$id,type:row.type,status,expiresAt:row.expiresAt};
    }));
    await audit({actorId:actor.userId,action:"verification.read",resourceType:"verification_check",outcome:"allowed"});
    return {rows:rows.filter(r=>r!==null),manager,revision:candidate.revision??1,canCreate:manager&&["reviewed","active"].includes(candidate.status),verifiers:manager&&["reviewed","active"].includes(candidate.status)?await eligibleVerifiers(actor,config,db):[]};
  });
}

import "server-only";
import {Client,Storage, type Models} from "node-appwrite";
import {randomUUID} from "node:crypto";
import {getEvidenceConfig,type EvidenceConfig} from "@/config/verification-env";
import {MAX_PDF,plausiblePdf,sha256,isClean} from "@/domains/verification/evidence";
import type {EvidenceDocument} from "@/domains/verification/rows";
import type {StaffIdentity} from "@/domains/identity/staff";
import {VerificationData,documentIdFor,verificationActor,verificationScope} from "./data";
import {check,Rejected,type DB} from "@/server/recruitment/data";
import {providerCode} from "@/server/auth/resolve";
import {stableRowId} from "@/domains/intake/plan";
type FileAccess=Pick<Storage,"getFile"|"createFile"|"getFileDownload"|"getBucket">;
export type EvidenceContext={actor:StaffIdentity;db:DB;config:EvidenceConfig;storage:FileAccess};
export async function evidenceActor():Promise<EvidenceContext|null>{
  const ctx=await verificationActor(),config=getEvidenceConfig(process.env);
  if(!ctx||!config||!ctx.actor.roles.includes("verifier"))return null;
  return {...ctx,config,storage:new Storage(new Client().setEndpoint(config.endpoint).setProject(config.projectId).setKey(config.APPWRITE_EVIDENCE_FILES_API_KEY))};
}
export async function boundedPdf(request:Request){
  if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/pdf"||!request.body||!(["identity",null].includes(request.headers.get("content-encoding"))))return {kind:"invalid" as const};
  const length=request.headers.get("content-length");
  if(length&&(!/^\d+$/.test(length)||Number(length)>MAX_PDF))return {kind:"too_large" as const};
  const reader=request.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_PDF){await reader.cancel();return {kind:"too_large" as const};}chunks.push(value);}
    const bytes=Buffer.concat(chunks,size);return plausiblePdf(bytes)?{kind:"ok" as const,bytes}:{kind:"invalid" as const};
  }catch{return {kind:"invalid" as const};}finally{reader.releaseLock();}
}
async function checkBucket(ctx:EvidenceContext){
  const b=await ctx.storage.getBucket({bucketId:ctx.config.APPWRITE_VERIFICATION_BUCKET_ID});
  check(b.$id===ctx.config.APPWRITE_VERIFICATION_BUCKET_ID&&b.enabled===true&&b.fileSecurity===true&&Array.isArray(b.$permissions)&&!b.$permissions.length&&b.maximumFileSize<=MAX_PDF&&b.maximumFileSize>0&&b.allowedFileExtensions.length===1&&b.allowedFileExtensions[0]==="pdf","blocked");
}
function verifyFile(doc:EvidenceDocument,file:Models.File){
  check(file.$id===doc.fileId&&file.bucketId===doc.bucketId&&file.sizeOriginal===doc.sizeBytes&&file.name==="evidence.pdf"&&Array.isArray(file.$permissions)&&file.$permissions.length===0&&file.chunksUploaded===file.chunksTotal,"blocked");
}
async function exactBytes(ctx:EvidenceContext,doc:EvidenceDocument){
  const file=await ctx.storage.getFile({bucketId:doc.bucketId,fileId:doc.fileId});verifyFile(doc,file);
  const bytes=Buffer.from(await ctx.storage.getFileDownload({bucketId:doc.bucketId,fileId:doc.fileId}));check(bytes.length===doc.sizeBytes&&sha256(bytes)===doc.sha256&&plausiblePdf(bytes),"blocked");return bytes;
}
async function transaction<T>(ctx:EvidenceContext,work:(d:VerificationData)=>Promise<T>){
  const tx=(await ctx.db.tables.createTransaction({ttl:120})).$id;if(!tx)throw Error("Missing transaction");let attempted=false;
  try{const result=await work(new VerificationData(ctx.db,ctx.actor,tx));attempted=true;const actual=await ctx.db.tables.updateTransaction({transactionId:tx,commit:true});if(actual.status!=="committed")throw Error("Unconfirmed");return result;}
  catch(e){if(!attempted)try{await ctx.db.tables.updateTransaction({transactionId:tx,rollback:true});}catch{/* TTL */}throw e;}
}
async function reviewing(ctx:EvidenceContext,d:VerificationData,checkId:string,now:number){
  const row=await d.record(checkId),active=await d.active(row,now,ctx.config.AEC_VERIFICATION_POLICY_VERSION);
  check(row.status==="reviewing"&&verificationScope(ctx.actor,"verification.review",row,active.allowed),"blocked");return {row,...active};
}
async function event(d:VerificationData,action:string,id:string,now:number){
  await d.create("audit_logs",stableRowId(action+":"+id+":"+randomUUID()),{actorType:"staff",actorId:d.actor.userId,action,resourceType:"document",resourceId:id,outcome:"allowed",occurredAt:new Date(now).toISOString(),correlationId:randomUUID()});
}
/** Reserve metadata first, write immutable private bytes, then confirm quarantine.
 * Any failed/ambiguous stage stays inaccessible; retry exact bytes, not a new ID. */
export async function uploadEvidence(ctx:EvidenceContext,checkId:string,bytes:Buffer,clock=Date.now){
  check(plausiblePdf(bytes),"invalid");const digest=sha256(bytes),id=documentIdFor(checkId);
  const first=new VerificationData(ctx.db,ctx.actor);
  await reviewing(ctx,first,checkId,clock());await checkBucket(ctx);
  await transaction(ctx,async d=>{
    const {row,candidate}=await reviewing(ctx,d,checkId,clock());
    if(row.evidenceDocumentId){const doc=await d.document(row);check(doc.sha256===digest&&doc.sizeBytes===bytes.length&&doc.bucketId===ctx.config.APPWRITE_VERIFICATION_BUCKET_ID,"conflict");check(doc.scanStatus!=="rejected","blocked");return;}
    check(row.revision<2147483647,"conflict");
    await d.create("documents",id,{teamId:row.teamId,ownerType:"verification_check",ownerId:row.$id,checkId:row.$id,bucketId:ctx.config.APPWRITE_VERIFICATION_BUCKET_ID,fileId:id,classification:"restricted_verification",originalName:"evidence.pdf",mime:"application/pdf",sizeBytes:bytes.length,sha256:digest,scanStatus:"pending_upload",uploadedAt:new Date(clock()).toISOString(),uploadedBy:ctx.actor.userId,revision:1});
    await d.patch("verification_checks",row.$id,{evidenceDocumentId:id,revision:row.revision+1});await d.fenceCandidate(candidate);await event(d,"evidence.reserve",id,clock());
  });
  // Re-read committed reservation before any external storage operation.
  const {row}=await reviewing(ctx,first,checkId,clock()),doc=await first.document(row);
  check(doc.sha256===digest&&doc.sizeBytes===bytes.length&&doc.bucketId===ctx.config.APPWRITE_VERIFICATION_BUCKET_ID,"conflict");
  if(doc.scanStatus==="quarantined"||doc.scanStatus==="clean"){await exactBytes(ctx,doc);return {kind:"replayed" as const};}
  check(doc.scanStatus==="pending_upload","blocked");
  try{await ctx.storage.createFile({bucketId:doc.bucketId,fileId:doc.fileId,file:new File([new Uint8Array(bytes)],"evidence.pdf",{type:"application/pdf"}),permissions:[]});}
  catch(e){if(providerCode(e)!==409){/* response may have been lost; confirm actual bytes below */}}
  await exactBytes(ctx,doc);
  await transaction(ctx,async d=>{
    const {row,candidate}=await reviewing(ctx,d,checkId,clock()),current=await d.document(row);
    check(current.sha256===digest&&current.bucketId===doc.bucketId&&current.fileId===doc.fileId,"conflict");
    if(current.scanStatus==="quarantined"||current.scanStatus==="clean")return;
    check(current.scanStatus==="pending_upload"&&current.revision<2147483647&&row.revision<2147483647,"conflict");
    await d.patch("documents",current.$id,{scanStatus:"quarantined",revision:current.revision+1});await d.patch("verification_checks",row.$id,{revision:row.revision+1});await d.fenceCandidate(candidate);await event(d,"evidence.quarantine",id,clock());
  });
  const final=await first.document((await reviewing(ctx,first,checkId,clock())).row);
  check(final.sha256===digest&&["quarantined","clean"].includes(final.scanStatus),"blocked");return {kind:"saved" as const};
}
export async function downloadEvidence(ctx:EvidenceContext,checkId:string,clock=Date.now){
  const d=new VerificationData(ctx.db,ctx.actor),row=await d.record(checkId),active=await d.active(row,clock(),ctx.config.AEC_VERIFICATION_POLICY_VERSION);
  check(active.allowed&&verificationScope(ctx.actor,"evidence.read",row)&&row.status!=="pending","denied");
  const doc=await d.document(row);check(doc.bucketId===ctx.config.APPWRITE_VERIFICATION_BUCKET_ID&&isClean(doc,ctx.config.AEC_EVIDENCE_SCAN_SECRET),"denied");
  await checkBucket(ctx);const bytes=await exactBytes(ctx,doc);
  // Re-read consent + exact document after provider fetch, never return a stale clean result.
  const latest=await d.record(checkId),fresh=await d.active(latest,clock(),ctx.config.AEC_VERIFICATION_POLICY_VERSION),current=await d.document(latest);
  check(fresh.allowed&&verificationScope(ctx.actor,"evidence.read",latest)&&current.revision===doc.revision&&current.sha256===doc.sha256&&current.bucketId===doc.bucketId&&isClean(current,ctx.config.AEC_EVIDENCE_SCAN_SECRET),"denied");
  await ctx.db.tables.createRow({databaseId:ctx.db.databaseId,tableId:"audit_logs",rowId:randomUUID(),permissions:[],data:{actorType:"staff",actorId:ctx.actor.userId,action:"evidence.download",resourceType:"document",resourceId:doc.$id,outcome:"allowed",correlationId:randomUUID(),occurredAt:new Date(clock()).toISOString()}});
  return bytes;
}
export function evidenceError(error:unknown){return error instanceof Rejected?{code:error.code.toUpperCase(),status:error.code==="denied"?404:error.code==="invalid"?400:409}:providerCode(error)===409?{code:"CONFLICT",status:409}:{code:"UNCONFIRMED",status:503};}

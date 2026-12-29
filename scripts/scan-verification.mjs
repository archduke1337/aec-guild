import {Client,TablesDB,Storage,Query} from "node-appwrite";
import {createHash,randomUUID} from "node:crypto";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {scanOutcome,scanDigest} from "./evidence-scan-policy.mjs";

const env=process.env,apply=process.argv.includes("--apply"),max=3145728;
const id=s=>typeof s==="string"&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/.test(s);
const hash=b=>createHash("sha256").update(b).digest("hex"),stable=s=>hash(s).slice(0,36);
const team=env.APPWRITE_STAFF_TEAM_ID,databaseId=env.APPWRITE_DATABASE_ID,bucketId=env.APPWRITE_VERIFICATION_BUCKET_ID,projectId=env.APPWRITE_PROJECT_ID,key=env.APPWRITE_EVIDENCE_SCANNER_API_KEY,secret=env.AEC_EVIDENCE_SCAN_SECRET;
const safeEnv={PATH:env.PATH??"/usr/bin:/bin",LANG:"C",TZ:"UTC"};
function scan(bytes){
  const dir=mkdtempSync(join(tmpdir(),"aec-scan-")),file=join(dir,"evidence.pdf");
  try{
    writeFileSync(file,bytes,{mode:0o600,flag:"wx"});
    const run=(program,args)=>spawnSync(program,args,{cwd:dir,env:{...safeEnv,HOME:dir,TMPDIR:dir},timeout:60000,maxBuffer:8*1024*1024,encoding:"utf8",stdio:["ignore","pipe","ignore"]});
    const pdf=run("qpdf",["--check",file]),result=run("qpdf",["--json","--json-stream-data=none",file]),malware=run("clamscan",["--no-summary","--max-filesize=3M","--max-scansize=16M","--alert-exceeds-max",file]);
    let graph=null;try{graph=JSON.parse(result.stdout);}catch{/* not safe */}
    return scanOutcome({parseExit:pdf.error?null:pdf.status,graphExit:result.error?null:result.status,graph,malwareExit:malware.error?null:malware.status});
  }finally{rmSync(dir,{recursive:true,force:true});}
}
try{
  if(!apply&&!process.argv.includes("--plan"))throw Error("Use --plan or --apply.");
  if(apply&&(!["AEC_VERIFICATION_ENABLED","AEC_VERIFICATION_STAGING_VERIFIED","AEC_VERIFICATION_CONSENT_APPROVED","AEC_EVIDENCE_UPLOADS_ENABLED","AEC_EVIDENCE_SCAN_WORKER_ENABLED","AEC_EVIDENCE_SCANNER_VERIFIED"].every(g=>env[g]==="true")||!/^([A-Za-z0-9][A-Za-z0-9._-]{0,63})$/.test(env.AEC_VERIFICATION_POLICY_VERSION??"")||!process.argv.includes("--confirm-project="+projectId)))throw Error("Explicit verification, consent, upload and scanner gates plus project confirmation required.");
  const endpoint=new URL(env.APPWRITE_ENDPOINT??"");
  if(endpoint.protocol!=="https:"||!endpoint.pathname.replace(/\/$/,"").endsWith("/v1")||endpoint.username||endpoint.password||endpoint.search||endpoint.hash||![team,databaseId,bucketId,projectId].every(id)||!key||[env.APPWRITE_API_KEY,env.APPWRITE_RUNTIME_API_KEY,env.APPWRITE_AUTH_API_KEY,env.APPWRITE_PROVISIONING_API_KEY,env.APPWRITE_EVIDENCE_FILES_API_KEY,env.APPWRITE_NOTIFICATION_API_KEY].includes(key)||!secret||secret.length<32||[key,env.AEC_VERIFICATION_HMAC_SECRET,env.AEC_RECRUITMENT_HMAC_SECRET,env.AEC_JOB_HMAC_SECRET,env.AEC_INTAKE_HMAC_SECRET,env.APPWRITE_LOGIN_RATE_SECRET].includes(secret))throw Error("Invalid dedicated scanner configuration.");
  const client=new Client().setEndpoint(endpoint.href.replace(/\/$/,"")).setProject(projectId).setKey(key),tables=new TablesDB(client),storage=new Storage(client);
  const bucket=await storage.getBucket({bucketId});
  if(bucket.$id!==bucketId||bucket.enabled!==true||bucket.fileSecurity!==true||!Array.isArray(bucket.$permissions)||bucket.$permissions.length||bucket.maximumFileSize>max||bucket.maximumFileSize<=0||bucket.allowedFileExtensions?.length!==1||bucket.allowedFileExtensions[0]!=="pdf")throw Error("Unsafe evidence bucket.");
  const candidates=await tables.listRows({databaseId,tableId:"documents",queries:[Query.equal("teamId",team),Query.equal("scanStatus","quarantined"),Query.limit(10)],total:false,ttl:0});
  let clean=0,rejected=0,skipped=0;
  const get=(tableId,rowId,tx,fields)=>tables.getRow({databaseId,tableId,rowId,...(fields?{queries:[Query.select(fields)]}:{}),...(tx?{transactionId:tx}:{})});
  const validDoc=d=>id(d.$id)&&d.teamId===team&&d.ownerType==="verification_check"&&d.ownerId===d.checkId&&id(d.checkId)&&d.$id===stable("verification-document:"+d.checkId)&&d.bucketId===bucketId&&d.fileId===d.$id&&d.classification==="restricted_verification"&&d.originalName==="evidence.pdf"&&d.mime==="application/pdf"&&Number.isInteger(d.sizeBytes)&&d.sizeBytes>0&&d.sizeBytes<=max&&/^[a-f0-9]{64}$/.test(d.sha256)&&d.scanStatus==="quarantined"&&!d.deletedAt&&Number.isInteger(d.revision)&&d.revision>=1&&d.revision<2147483647;
  async function related(d,tx){
    const c=await get("verification_checks",d.checkId,tx);
    if(c.$id!==d.checkId||c.teamId!==team||c.evidenceDocumentId!==d.$id||c.assignedVerifierId!==d.uploadedBy||c.status!=="reviewing"||c.revokedAt||!(Date.parse(c.expiresAt)>Date.now())||c.policyVersion!==env.AEC_VERIFICATION_POLICY_VERSION||!id(c.professionalId)||!Number.isInteger(c.revision)||c.revision<1||c.revision>=2147483647||c.consentRecordId!==stable("verification-consent:"+c.$id))return null;
    const p=await get("professionals",c.professionalId,tx,["$id","teamId","status","revision"]);
    if(p.$id!==c.professionalId||p.teamId!==team||!["reviewed","active"].includes(p.status)||!Number.isInteger(p.revision??1)||(p.revision??1)<1||(p.revision??1)>=2147483647)return null;
    for(const scoped of [false,true]){
      const purpose=scoped?"verification_processing":"recruitment_processing",result=await tables.listRows({databaseId,tableId:"consent_records",queries:[Query.equal("teamId",team),Query.equal("subjectId",p.$id),Query.equal("purpose",purpose),...(scoped?[Query.equal("scopeRef",c.$id)]:[]),Query.limit(3)],total:true,ttl:0,...(tx?{transactionId:tx}:{})});
      if(result.total!==1||result.rows.length!==1)return null;
      const g=result.rows[0];
      if(g.teamId!==team||g.subjectId!==p.$id||g.subjectType!=="professional"||g.purpose!==purpose||g.status!=="granted"||(!scoped&&g.scopeRef)||g.eventOf||g.withdrawnAt||!Number.isFinite(Date.parse(g.grantedAt))||Date.parse(g.grantedAt)>Date.now()||scoped&&(g.$id!==c.consentRecordId||g.scopeRef!==c.$id||g.policyVersion!==c.policyVersion||g.recordedBy!==c.assignedBy))return null;
    }
    return {check:c,candidate:p};
  }
  if(apply)for(const candidate of candidates.rows){
    if(!validDoc(candidate)||!await related(candidate)){skipped++;continue;}
    const f=await storage.getFile({bucketId,fileId:candidate.fileId});
    if(f.$id!==candidate.fileId||f.bucketId!==bucketId||f.name!=="evidence.pdf"||f.sizeOriginal!==candidate.sizeBytes||f.chunksUploaded!==f.chunksTotal||!Array.isArray(f.$permissions)||f.$permissions.length){skipped++;continue;}
    const bytes=Buffer.from(await storage.getFileDownload({bucketId,fileId:candidate.fileId}));
    if(bytes.length!==candidate.sizeBytes||hash(bytes)!==candidate.sha256){skipped++;continue;}
    const scanStatus=scan(bytes);if(scanStatus==="quarantined"){skipped++;continue;}
    const tx=(await tables.createTransaction({ttl:60})).$id;let attempted=false;
    try{
      const d=await get("documents",candidate.$id,tx),parent=await related(d,tx);
      if(!validDoc(d)||!parent||d.revision!==candidate.revision||d.sha256!==candidate.sha256){await tables.updateTransaction({transactionId:tx,rollback:true});skipped++;continue;}
      const {check:c,candidate:p}=parent;
      const scanAt=new Date().toISOString(),scanAttestation=scanDigest({...d,scanStatus,scanAt},secret);
      await tables.updateRow({databaseId,tableId:"documents",rowId:d.$id,permissions:[],transactionId:tx,data:{scanStatus,scanAt,scanAttestation,revision:d.revision+1}});
      await tables.updateRow({databaseId,tableId:"verification_checks",rowId:c.$id,permissions:[],transactionId:tx,data:{revision:c.revision+1}});
      await tables.updateRow({databaseId,tableId:"professionals",rowId:p.$id,permissions:[],transactionId:tx,data:{revision:(p.revision??1)+1}});
      await tables.createRow({databaseId,tableId:"audit_logs",rowId:stable("evidence-scan:"+d.$id+":"+d.revision),permissions:[],transactionId:tx,data:{actorType:"system",action:"evidence.scan."+scanStatus,resourceType:"document",resourceId:d.$id,outcome:"allowed",occurredAt:scanAt,correlationId:randomUUID()}});
      attempted=true;if((await tables.updateTransaction({transactionId:tx,commit:true})).status!=="committed")throw Error("Unconfirmed");
      if(scanStatus==="clean")clean++;else rejected++;
    }catch(e){if(!attempted)try{await tables.updateTransaction({transactionId:tx,rollback:true});}catch{/* TTL */}if(e?.code===409){skipped++;continue;}throw e;}
  }
  console.log(apply?`Clean: ${clean}; rejected: ${rejected}; skipped/quarantined: ${skipped}. Batch max 10.`:`Quarantined batch: ${candidates.rows.length} (read-only metadata plan; no downloads)`);
}catch(e){console.error("Scanner stopped:",e?.code?"Provider status "+e.code:"Check configuration, tool setup and provider state.");process.exitCode=1;}

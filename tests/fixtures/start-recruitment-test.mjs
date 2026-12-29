// Loopback-only synthetic Appwrite fixture. No auth bypass or fixture route in
// production source. The real SDK performs HTTPS reads against this stub.
import { createServer } from "node:https";
import { mkdtempSync,readFileSync,rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync,spawn } from "node:child_process";
import { createHash,createHmac } from "node:crypto";
const dir=mkdtempSync(join(tmpdir(),"aec-test-cert-")),key=join(dir,"key.pem"),cert=join(dir,"cert.pem");
execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-keyout",key,"-out",cert,"-days","1","-subj","/CN=127.0.0.1","-addext","subjectAltName=IP:127.0.0.1"],{stdio:"ignore"});
const hash=s=>createHash("sha256").update(s).digest("hex").slice(0,36);
const d="2026-12-28T12:00:00Z",teamId="test-team",ownerId="recruiter";
const rows={},put=(table,id,data)=>{(rows[table]??={})[id]={$id:id,$createdAt:d,$updatedAt:d,$permissions:[],...data};};
for(const [id,name] of [["manager","Synthetic Manager"],["recruiter","Synthetic Recruiter"]])put("staff_profiles",id,{teamId,authUserId:id,displayName:name,active:true,timezone:"Asia/Kolkata"});
const members=["manager","recruiter"].map(id=>({$id:"membership-"+id,userId:id,teamId,roles:[id],confirm:true}));
const lead="converted-lead",req=hash("requirement:"+lead),org=hash("org:"+lead),candidate="candidate",sub=hash("submission:"+req+":"+candidate);
const leadData={teamId,ownerId,companyName:"Synthetic Studio",roleTitle:"BIM Coordinator",contactName:"Synthetic Contact",email:"contact@example.invalid",phone:"+910000000001",city:"Pune",disciplineId:"bim",openings:2,urgency:"flexible",revision:1};
put("employer_leads","new-lead",{...leadData,status:"qualified"});
put("employer_leads",lead,{...leadData,status:"converted",convertedRequirementId:req,organizationId:org});
put("organizations",org,{teamId,ownerId,revision:1,legalDisplayName:"Synthetic Studio",city:"Pune",legitimacyStatus:"approved",reviewedAt:d,reviewRef:"REVIEW-1"});
put("hiring_requirements",req,{teamId,ownerId,revision:4,organizationId:org,employerLeadId:lead,title:"BIM Coordinator",city:"Pune",disciplineId:"bim",openings:2,filledCount:0,urgency:"flexible",status:"active",agreementRef:"TERMS-001",activatedAt:d});
put("professionals",candidate,{teamId,ownerId,revision:1,fullName:"Synthetic Candidate",email:"candidate@example.invalid",normalizedEmail:"candidate@example.invalid",phone:"+910000000002",normalizedPhone:"910000000002",city:"Pune",disciplineId:"bim",experienceMonths:24,availability:"available_now",status:"active"});
put("candidate_submissions",sub,{teamId,ownerId,revision:3,requirementId:req,professionalId:candidate,stage:"shortlisted",screeningSummary:"Synthetic reviewed skills"});
put("follow_ups","task",{teamId,revision:1,entityType:"hiring_requirement",entityId:req,assignedTo:ownerId,dueAt:d,status:"open",summary:"Review candidate shortlist"});
for(const [id,subjectType,purpose] of [[lead,"employer_lead","hiring_request_processing"],["new-lead","employer_lead","hiring_request_processing"],[candidate,"professional","recruitment_processing"]])put("consent_records","grant-"+id,{teamId,subjectType,subjectId:id,purpose,policyVersion:"synthetic-v1",status:"granted",source:"test",grantedAt:d});
const withdrawnCandidate="withdrawn-candidate",withdrawnSub=hash("submission:"+req+":"+withdrawnCandidate),introConsent=hash("introduction-consent:"+withdrawnSub);
put("professionals",withdrawnCandidate,{teamId,ownerId,revision:2,fullName:"Restricted Synthetic Candidate",email:"private@example.invalid",normalizedEmail:"private@example.invalid",phone:"+910000000003",normalizedPhone:"910000000003",city:"Pune",disciplineId:"bim",experienceMonths:24,availability:"available_now",status:"active"});
put("candidate_submissions",withdrawnSub,{teamId,ownerId,revision:9,requirementId:req,professionalId:withdrawnCandidate,stage:"hired",consentRecordId:introConsent});
put("consent_records","grant-withdrawn",{teamId,subjectType:"professional",subjectId:withdrawnCandidate,purpose:"recruitment_processing",policyVersion:"test-v1",status:"granted",source:"test",grantedAt:d});
put("consent_records","withdrawn-processing",{teamId,subjectType:"professional",subjectId:withdrawnCandidate,purpose:"recruitment_processing",policyVersion:"test-v1",status:"withdrawn",source:"test",eventOf:"grant-withdrawn",withdrawnAt:d});
put("consent_records",introConsent,{teamId,subjectType:"professional",subjectId:withdrawnCandidate,purpose:"employer_introduction",scopeRef:req,policyVersion:"test-v1",status:"granted",source:"test",grantedAt:d,recordedBy:"manager"});
put("profile_shares",hash("share:"+withdrawnSub),{teamId,revision:2,requirementId:req,professionalId:withdrawnCandidate,organizationId:org,submissionId:withdrawnSub,consentRecordId:introConsent,approvedBy:"manager",approvalRef:"PRIVATE-REF",policyVersion:"test-v1",allowedFields:"fullName,disciplineId,experienceMonths,city,availability",status:"shared",expiresAt:d,sharedAt:d});
const jobSecret="synthetic-jobs-secret-never-production";
const jobEnabled=process.env.AEC_TEST_JOBS==="true";
if(jobEnabled){
  put("staff_profiles","publisher",{teamId,authUserId:"publisher",displayName:"Synthetic Publisher",active:true,timezone:"Asia/Kolkata"});
  members.push({$id:"membership-publisher",userId:"publisher",teamId,roles:["publisher"],confirm:true});
  const now=Date.now(),earlier=new Date(now-86400000*2).toISOString(),live=new Date(now+86400000*10).toISOString(),past=new Date(now-1000).toISOString();
  const makeJob=(id,slug,status,expiresAt,title)=>{
    const j={$id:id,teamId,ownerId,requirementId:req,slug,revision:4,applicationRevision:1,publicTitle:title,disciplineId:"bim",city:"Pune",normalizedCity:"pune",mode:"hybrid",employmentType:"permanent",expMinMonths:12,expMaxMonths:36,publicDescription:"Coordinate multidisciplinary design and construction project models.",expiresAt,status,createdBy:ownerId,approvedBy:"manager",approvedAt:earlier,publishedBy:"publisher",publishedAt:earlier};
    j.approvalDigest=createHmac("sha256",jobSecret).update(JSON.stringify([id,teamId,req,ownerId,slug,j.publicTitle,j.disciplineId,j.city,j.normalizedCity,j.mode,j.employmentType,j.expMinMonths,j.expMaxMonths,j.publicDescription,new Date(j.expiresAt).toISOString(),j.approvedBy,new Date(j.approvedAt).toISOString()])).digest("hex");
    put("jobs",id,j);
  };
  const id=hash("job:"+teamId+":"+req);
  makeJob(id,"synthetic-bim-coordinator","published",live,"Synthetic BIM Coordinator");
  makeJob("expired-job","synthetic-expired","published",past,"Synthetic Expired Role");
  makeJob("approved-job","synthetic-approved","approved",live,"Synthetic Approved Role");
  put("intake_submissions","job-receipt",{teamId,kind:"professional",createdProfessionalId:candidate,linkedJobId:id,status:"pending_review"});
  put("job_applications",hash("application:job-receipt"),{teamId,jobId:id,professionalId:candidate,intakeSubmissionId:"job-receipt",ownerId,revision:1,status:"reviewed",appliedAt:earlier});
}
const verificationEnabled=process.env.AEC_TEST_VERIFICATION==="true";
if(verificationEnabled){
  for(const id of ["verifier","other-verifier"]){
    put("staff_profiles",id,{teamId,authUserId:id,displayName:"Synthetic "+id,active:true,timezone:"Asia/Kolkata"});
    members.push({$id:"membership-"+id,userId:id,teamId,roles:["verifier"],confirm:true});
  }
  const now=Date.now(),createdAt=new Date(now-3600000).toISOString(),expiresAt=new Date(now+86400000*10).toISOString();
  const makeCheck=(id,type,status,doc=false)=>{
    const consentRecordId=hash("verification-consent:"+id),evidenceDocumentId=hash("verification-document:"+id);
    put("verification_checks",id,{teamId,professionalId:candidate,type,status,assignedVerifierId:"verifier",assignedBy:"manager",revision:2,consentRecordId,consentRef:"synthetic-consent-private",policyVersion:"test-v1",createdAt,expiresAt,...(status==="reviewing"?{startedAt:createdAt}:{}),...(doc?{evidenceDocumentId}:{})});
    put("consent_records",consentRecordId,{teamId,subjectType:"professional",subjectId:candidate,purpose:"verification_processing",scopeRef:id,policyVersion:"test-v1",status:"granted",source:"test",grantedAt:createdAt,recordedBy:"manager"});
    if(doc)put("documents",evidenceDocumentId,{teamId,ownerType:"verification_check",ownerId:id,checkId:id,bucketId:"test-evidence",fileId:evidenceDocumentId,classification:"restricted_verification",originalName:"evidence.pdf",mime:"application/pdf",sizeBytes:100,sha256:"a".repeat(64),scanStatus:"quarantined",uploadedAt:createdAt,uploadedBy:"verifier",revision:1});
  };
  makeCheck("reviewing-check","education","reviewing");
  makeCheck("quarantined-check","employment","reviewing",true);
  const receipt="synthetic-receipt",outboxId=hash(receipt+":staff");
  put("notification_outbox",outboxId,{teamId,eventKey:"intake:"+receipt+":staff",channel:"staff_email",recipientRef:teamId,templateKey:"intake_received",payloadRef:receipt,status:"retry_wait",attempts:1,nextAttemptAt:expiresAt,providerMessageId:hash("aec-mail:"+outboxId),lastErrorCode:"NO_APPROVED_RECIPIENT"});
}
function filtered(values,url){
  let limit=25,offset=0;
  for(const [key,value] of url.searchParams.entries()){
    if(!key.startsWith("queries"))continue;
    const q=JSON.parse(value);
    if(q.method==="equal")values=values.filter(row=>q.values.includes(row[q.attribute]));
    if(q.method==="greaterThan")values=values.filter(row=>String(row[q.attribute])>String(q.values[0]));
    if(q.method==="greaterThanEqual")values=values.filter(row=>Number(row[q.attribute])>=Number(q.values[0]));
    if(q.method==="lessThanEqual")values=values.filter(row=>Number(row[q.attribute])<=Number(q.values[0]));
    if(q.method==="limit")limit=q.values[0];
    if(q.method==="offset")offset=q.values[0];
  }
  return {total:values.length,items:values.slice(offset,offset+limit)};
}
const server=createServer({key:readFileSync(key),cert:readFileSync(cert)},async(r,res)=>{
  const json=(body,status=200)=>{res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(body));};
  const url=new URL(r.url,"https://127.0.0.1"),path=url.pathname;
  try{
    const session=r.headers["x-appwrite-session"],runtime=r.headers["x-appwrite-key"]==="synthetic-runtime-key";
    const uid=session==="synthetic-manager-session"?"manager":session==="synthetic-recruiter-session"?"recruiter":jobEnabled&&session==="synthetic-publisher-session"?"publisher":verificationEnabled&&session==="synthetic-verifier-session"?"verifier":verificationEnabled&&session==="synthetic-other-verifier-session"?"other-verifier":null;
    if(path==="/v1/account"&&uid)return json({$id:uid,status:true,emailVerification:true,name:uid});
    if(path==="/v1/account/sessions/current"&&uid)return json({$id:"synthetic-session",userId:uid,$createdAt:new Date(Date.now()-1000).toISOString(),expire:new Date(Date.now()+3600000).toISOString(),factors:["password"]});
    if(path==="/v1/teams/test-team/memberships"&&uid){const result=filtered(members,url);return json({total:result.total,memberships:result.items});}
    const m=path.match(/^\/v1\/tablesdb\/test-db\/tables\/([a-z_]+)\/rows(?:\/([a-zA-Z0-9._-]+))?$/);
    if(!m||!runtime)return json({message:"Synthetic unauthorized",type:"user_unauthorized",code:401},401);
    const [,table,id]=m;
    if(r.method==="POST"&&table==="audit_logs"&&!id){for await(const _ of r){void _;}return json({$id:"synthetic-audit"},201);}
    if(r.method!=="GET")return json({message:"Synthetic writes intercepted in browser fixture",code:403},403);
    if(id){const row=rows[table]?.[id];return row?json(row):json({message:"Synthetic missing",type:"row_not_found",code:404},404);}
    const result=filtered(Object.values(rows[table]??{}),url);return json({total:result.total,rows:result.items});
  }catch{return json({message:"Synthetic fixture parse failure",code:500},500);}
});
await new Promise(resolve=>server.listen(3333,"127.0.0.1",resolve));
const child=spawn("pnpm",["start","--hostname","127.0.0.1","--port","3002"],{stdio:"inherit",env:{...process.env,NODE_EXTRA_CA_CERTS:cert,APPWRITE_ENDPOINT:"https://127.0.0.1:3333/v1/",APPWRITE_PROJECT_ID:"synthetic-project",APPWRITE_DATABASE_ID:"test-db",APPWRITE_STAFF_TEAM_ID:teamId,APPWRITE_RUNTIME_API_KEY:"synthetic-runtime-key",APPWRITE_AUTH_API_KEY:"synthetic-auth-key",APPWRITE_AUTH_ENABLED:"true",APPWRITE_REQUIRE_MFA:"false",APPWRITE_RECOVERY_ENABLED:"false",APPWRITE_LOGIN_RATE_SECRET:"synthetic-login-secret-never-production",APP_BASE_URL:"http://127.0.0.1:3002",AEC_RECRUITMENT_ENABLED:"true",AEC_RECRUITMENT_STAGING_VERIFIED:"true",AEC_RECRUITMENT_HMAC_SECRET:"synthetic-recruitment-secret-never-production",AEC_INTRODUCTION_VERIFIED:"false",AEC_INTAKE_ENABLED:jobEnabled?"true":"false",VERCEL:"0",...(jobEnabled?{AEC_JOBS_ENABLED:"true",AEC_JOBS_STAGING_VERIFIED:"true",AEC_JOB_HMAC_SECRET:jobSecret,AEC_PUBLIC_JOBS_ENABLED:"true",AEC_JOB_APPLICATIONS_ENABLED:"true",AEC_INTAKE_STAGING_VERIFIED:"true",AEC_CONSENT_APPROVED:"true",AEC_OUTBOX_VERIFIED:"true",AEC_CONSENT_POLICY_VERSION:"test-v1",AEC_CONSENT_POLICY_URL:"https://example.invalid/privacy",AEC_INTAKE_HMAC_SECRET:"synthetic-intake-secret-never-production",TURNSTILE_SITE_KEY:"synthetic-site",TURNSTILE_SECRET_KEY:"synthetic-key"}:{}),...(verificationEnabled?{AEC_VERIFICATION_ENABLED:"true",AEC_VERIFICATION_STAGING_VERIFIED:"true",AEC_VERIFICATION_CONSENT_APPROVED:"true",AEC_VERIFICATION_POLICY_VERSION:"test-v1",AEC_VERIFICATION_HMAC_SECRET:"synthetic-verification-secret-never-production",AEC_EVIDENCE_UPLOADS_ENABLED:"true",AEC_EVIDENCE_SCANNER_VERIFIED:"true",APPWRITE_VERIFICATION_BUCKET_ID:"test-evidence",APPWRITE_EVIDENCE_FILES_API_KEY:"synthetic-files-key",AEC_EVIDENCE_SCAN_SECRET:"synthetic-scan-secret-never-production",AEC_NOTIFICATION_MONITOR_ENABLED:"true"}:{})}});
function cleanup(){server.close();rmSync(dir,{recursive:true,force:true});}
child.on("exit",code=>{cleanup();process.exit(code??0);});
for(const sig of ["SIGINT","SIGTERM"])process.on(sig,()=>{child.kill(sig);});

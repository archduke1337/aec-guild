// Loopback-only synthetic Appwrite fixture. No auth bypass or fixture route in
// production source. The real SDK performs HTTPS reads against this stub.
import { createServer } from "node:https";
import { mkdtempSync,readFileSync,rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync,spawn } from "node:child_process";
import { createHash } from "node:crypto";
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
function filtered(values,url){
  let limit=25,offset=0;
  for(const [key,value] of url.searchParams.entries()){
    if(!key.startsWith("queries"))continue;
    const q=JSON.parse(value);
    if(q.method==="equal")values=values.filter(row=>q.values.includes(row[q.attribute]));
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
    const uid=session==="synthetic-manager-session"?"manager":session==="synthetic-recruiter-session"?"recruiter":null;
    if(path==="/v1/account"&&uid)return json({$id:uid,status:true,emailVerification:true,name:uid});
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
const child=spawn("pnpm",["start","--hostname","127.0.0.1","--port","3002"],{stdio:"inherit",env:{...process.env,NODE_EXTRA_CA_CERTS:cert,APPWRITE_ENDPOINT:"https://127.0.0.1:3333/v1",APPWRITE_PROJECT_ID:"synthetic-project",APPWRITE_DATABASE_ID:"test-db",APPWRITE_STAFF_TEAM_ID:teamId,APPWRITE_RUNTIME_API_KEY:"synthetic-runtime-key",APPWRITE_AUTH_API_KEY:"synthetic-auth-key",APPWRITE_AUTH_ENABLED:"true",APPWRITE_REQUIRE_MFA:"false",APPWRITE_RECOVERY_ENABLED:"false",APPWRITE_LOGIN_RATE_SECRET:"synthetic-login-secret-never-production",APP_BASE_URL:"http://127.0.0.1:3002",AEC_RECRUITMENT_ENABLED:"true",AEC_RECRUITMENT_STAGING_VERIFIED:"true",AEC_RECRUITMENT_HMAC_SECRET:"synthetic-recruitment-secret-never-production",AEC_INTRODUCTION_VERIFIED:"false",AEC_INTAKE_ENABLED:"false",VERCEL:"0"}});
function cleanup(){server.close();rmSync(dir,{recursive:true,force:true});}
child.on("exit",code=>{cleanup();process.exit(code??0);});
for(const sig of ["SIGINT","SIGTERM"])process.on(sig,()=>{child.kill(sig);});

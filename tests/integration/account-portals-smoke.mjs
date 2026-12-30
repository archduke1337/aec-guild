// Explicit project-confirmed HTTP smoke. Creates unique synthetic staff and portal
// identities, verifies direct password sessions, scopes and cleanup; never logs
// passwords, cookies, personal details or provider response bodies.
import {Client,Users,Teams,TablesDB,ID,Query} from "node-appwrite";
import {randomBytes} from "node:crypto";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const env=process.env,origin=env.APP_BASE_URL,projectId=env.APPWRITE_PROJECT_ID;
if(!origin||!projectId||!env.APPWRITE_API_KEY||!process.argv.includes("--apply")||!process.argv.includes("--confirm-project="+projectId))throw Error("Explicit project confirmation required");
const client=new Client().setEndpoint(env.APPWRITE_ENDPOINT).setProject(projectId).setKey(env.APPWRITE_API_KEY),users=new Users(client),teams=new Teams(client),tables=new TablesDB(client);
const databaseId=env.APPWRITE_DATABASE_ID||"aec_guild",teamId=env.APPWRITE_STAFF_TEAM_ID||"aec_staff",suffix=randomBytes(8).toString("hex"),emails=[],tracked=new Set(),completed=[];
const email=role=>{const value="aec-smoke-"+role+"-"+suffix+"@example.invalid";emails.push(value);return value;};
const password=()=>randomBytes(32).toString("base64url")+"!9aA";
const cookieName=kind=>origin.startsWith("https:")?"__Host-aec_"+kind:"aec_"+kind+"_dev";
const request=async(path,{form,cookie}={})=>fetch(origin+path,{method:form?"POST":"GET",redirect:"manual",headers:{...(cookie?{cookie}:{}),...(form?{origin,"content-type":"application/x-www-form-urlencoded"}:{})},body:form?new URLSearchParams(form):undefined,signal:AbortSignal.timeout(60000)});
const redirect=(r,path)=>{assert.equal(r.status,303,"Expected POST redirect");assert.equal(new URL(r.headers.get("location"),origin).pathname,path,"Unexpected redirect");};
function sessionCookie(r,kind){const n=cookieName(kind),set=r.headers.getSetCookie().find(v=>v.startsWith(n+"="));assert.ok(set&&set.split(";")[0]!==n+"=","Session cookie missing");assert.ok(/HttpOnly/i.test(set)&&/SameSite=Strict/i.test(set));return set.split(";")[0];}
async function html(path,cookie,marker){const r=await request(path,{cookie});assert.equal(r.status,200,"Dashboard unavailable: "+path);assert.ok((await r.text()).includes(marker),"Dashboard marker missing: "+path);assert.ok(r.headers.get("cache-control")?.includes("no-store"));return r;}
async function lookup(e){const found=await users.list({queries:[Query.equal("email",e),Query.limit(2)],total:true});assert.equal(found.total,1,"Synthetic identity not found");assert.equal(found.users[0].email,e);tracked.add(found.users[0].$id);return found.users[0];}
async function createOwner(){const e=email("owner"),pw=password(),userId=ID.unique();tracked.add(userId);await users.create({userId,email:e,password:pw,name:"Synthetic Owner"});await teams.createMembership({teamId,userId,roles:["owner","manager"]});await tables.createRow({databaseId,tableId:"staff_profiles",rowId:userId,permissions:[],data:{authUserId:userId,teamId,displayName:"Synthetic Owner",active:true,timezone:"Asia/Kolkata",operatorEnrolled:true}});return {email:e,password:pw,marker:"Synthetic Owner",userId};}
async function loginStaff(e,pw){const r=await request("/api/v1/auth/login",{form:{email:e,password:pw}});redirect(r,"/workspace");return sessionCookie(r,"staff");}
async function logoutStaff(cookie){const out=await request("/api/v1/auth/logout",{cookie,form:{}});redirect(out,"/workspace/login");assert.equal((await request("/workspace",{cookie})).status,307);}
async function anonDenied(tableId,rowId){const c=new Client().setEndpoint(env.APPWRITE_ENDPOINT).setProject(projectId);try{await new TablesDB(c).getRow({databaseId,tableId,rowId});throw Error("Anonymous direct read unexpectedly succeeded");}catch(e){assert.ok([401,403,404].includes(e.code),"Anonymous row not denied");}}
async function createStaff(cookie,role){const e=email(role),name="Synthetic "+role,pw=password();const r=await request("/api/v1/staff/create",{cookie,form:{email:e,name,role,password:pw}});assert.equal(r.status,201,"Direct staff provisioning failed: "+role);const u=await lookup(e);return {email:e,password:pw,name,userId:u.$id,role};}
const moduleByRole={manager:"Employer leads",recruiter:"Candidate registrations",verifier:"Verification checks",publisher:"Job publishing",finance:"Commercial records"};
async function verifyStaff(staff){
 const cookie=await loginStaff(staff.email,staff.password);
 try{
  await html("/workspace",cookie,staff.name);await html("/workspace",cookie,moduleByRole[staff.role]);
  assert.equal((await request("/workspace/staff",{cookie})).status,404);
  const forbidden=await request("/api/v1/staff/create",{cookie,form:{email:"blocked@example.invalid",name:"Blocked",role:"manager",password:password()}});assert.equal(forbidden.status,403);
  await anonDenied("staff_profiles",staff.userId);
  if(staff.role==="manager"||staff.role==="recruiter")await html("/workspace/leads",cookie,"Employer leads");
  completed.push(staff.role);console.log(staff.role+": password login, dashboard, role boundary and private row denial passed");
 }finally{await logoutStaff(cookie);}
}
async function portal(kind){const e=email(kind),pw=password(),root="/portal/"+kind,api="/api/v1/portal/"+kind;let cookie;
 try{
  const r=await request(api,{form:{step:"register",email:e,password:pw,name:"Synthetic "+kind,acknowledge:"yes"}});redirect(r,root);cookie=sessionCookie(r,"portal");
  const u=await lookup(e);await html(root,cookie,"Synthetic "+kind);await anonDenied("portal_profiles",u.$id);
  const edit=await request(api,{cookie,form:{step:"save",displayName:"Updated "+kind,headline:"Synthetic title",city:"Pune"}});redirect(edit,root);assert.equal(new URL(edit.headers.get("location")).searchParams.get("notice"),"saved");
  const p=await tables.getRow({databaseId,tableId:"portal_profiles",rowId:u.$id});assert.equal(p.displayName,"Updated "+kind);assert.equal(p.kind,kind);assert.equal(p.authUserId,u.$id);
  assert.equal((await request("/portal/"+(kind==="candidate"?"employer":"candidate"),{cookie})).status,307);assert.equal((await request("/workspace",{cookie})).status,307);
  redirect(await request(api,{cookie,form:{step:"logout"}}),root+"/login");assert.equal((await request(root,{cookie})).status,307);
  cookie=sessionCookie(await request(api,{form:{step:"login",email:e,password:pw}}),"portal");await html(root,cookie,"Updated "+kind);completed.push(kind);console.log(kind+": registration, persisted profile, cross-role denial, password login and logout passed");
 }finally{if(cookie)await request(api,{cookie,form:{step:"logout"}});}
}
async function cleanup(){
 for(const e of emails)try{const found=await users.list({queries:[Query.equal("email",e),Query.limit(2)],total:true});for(const u of found.users)if(u.email===e)tracked.add(u.$id);}catch{process.exitCode=1;console.error("Synthetic identity reconciliation failed");}
 for(const userId of tracked){
  for(const tableId of ["staff_invites","staff_profiles","staff_lifecycle_locks","portal_profiles"])try{await tables.deleteRow({databaseId,tableId,rowId:userId});}catch(e){if(e.code!==404){process.exitCode=1;console.error("Cleanup row failed",tableId,e.code??"network");}}
  try{const ms=await teams.listMemberships({teamId,queries:[Query.equal("userId",userId),Query.limit(10)],total:true});assert.equal(ms.total,ms.memberships.length);for(const m of ms.memberships)await teams.deleteMembership({teamId,membershipId:m.$id});}catch(e){process.exitCode=1;console.error("Cleanup membership failed",e.code??"network");}
  try{await users.delete({userId});}catch(e){if(e.code!==404){process.exitCode=1;console.error("Cleanup auth failed",e.code??"network");}}
 }
 console.log("Synthetic identity cleanup attempted:",tracked.size,"; audit evidence and rate buckets retained for accountability.");
}
try{
 const owner=env.AEC_SMOKE_OWNER_FILE?{...JSON.parse(readFileSync(env.AEC_SMOKE_OWNER_FILE,"utf8")),marker:"Gaurav Yadav"}:await createOwner();
 const ownerCookie=await loginStaff(owner.email,owner.password);
 try{
  await html("/workspace",ownerCookie,owner.marker);await html("/workspace/staff",ownerCookie,"Create staff account");await html("/workspace/leads",ownerCookie,"Employer leads");await anonDenied("staff_profiles",owner.userId);
  assert.equal((await request("/api/v1/auth/activate",{form:{}})).status,410);assert.equal((await request("/api/v1/staff/invite",{form:{}})).status,410);
  completed.push("owner");console.log("owner: password login, owner dashboard, staff directory and retired activation passed");
  // Provision and test each role independently so failures do not conceal other
  // results. Limit concurrent traffic to the self-hosted provider.
  const staff=[];
  for(const role of ["manager","recruiter","verifier","publisher","finance"])try{staff.push(await createStaff(ownerCookie,role));}catch(e){process.exitCode=1;console.error(role+": provisioning failed",e.message);}
  for(let i=0;i<staff.length;i+=2){const results=await Promise.allSettled(staff.slice(i,i+2).map(verifyStaff));for(const r of results)if(r.status==="rejected"){process.exitCode=1;console.error("Staff flow failed",r.reason?.message);}}
 }finally{await logoutStaff(ownerCookie);}
 for(const kind of ["candidate","employer"])try{await portal(kind);}catch(e){process.exitCode=1;console.error(kind+": flow failed",e.message);}
}catch(e){process.exitCode=1;console.error("Smoke stopped:",e.code??"",e.message);}finally{await cleanup();}
console.log("Verified roles:",completed.join(",")||"none");
if(completed.length!==8)process.exitCode=1;

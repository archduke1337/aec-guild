import assert from "node:assert/strict";
import { randomUUID,createHash } from "node:crypto";
import { Client,TablesDB,Query } from "node-appwrite";

// Tests the existing Appwrite project's real transaction contract, never a
// production project. Synthetic rows only; outbox intents are blocked and
// use a non-dispatchable event namespace. Explicitly delete test rows.
const e=process.env;
const required=["APPWRITE_ENDPOINT","APPWRITE_PROJECT_ID","APPWRITE_DATABASE_ID","APPWRITE_STAFF_TEAM_ID","APPWRITE_RUNTIME_API_KEY","APPWRITE_TEST_PROJECT_ID"];
if(required.some(key=>!e[key])||e.APPWRITE_TEST_PROJECT_ID!==e.APPWRITE_PROJECT_ID||e.APPWRITE_INTAKE_TEST_ONLY!=="true"){
  console.error("Refused: explicitly configure the isolated staging project and APPWRITE_INTAKE_TEST_ONLY=true.");
  process.exit(1);
}
const endpoint=new URL(e.APPWRITE_ENDPOINT);
if(endpoint.protocol!=="https:"||!endpoint.pathname.replace(/\/$/,"").endsWith("/v1")||endpoint.username||endpoint.password||endpoint.search||endpoint.hash)throw Error("Invalid Appwrite endpoint");
const tables=new TablesDB(new Client().setEndpoint(endpoint.href.replace(/\/$/,"")).setProject(e.APPWRITE_PROJECT_ID).setKey(e.APPWRITE_RUNTIME_API_KEY));
const databaseId=e.APPWRITE_DATABASE_ID,teamId=e.APPWRITE_STAFF_TEAM_ID;
const key=createHash("sha256").update(randomUUID()).digest("hex");
const subject=randomUUID(),receipt=randomUUID(),now=new Date().toISOString();
const records=[
  {tableId:"employer_leads",rowId:subject,data:{teamId,companyName:"Synthetic integration smoke",contactName:"Synthetic",email:"integration@example.invalid",phone:"+910000000001",disciplineId:"bim",roleTitle:"Synthetic BIM role",openings:1,city:"Synthetic",urgency:"flexible",status:"new",source:"integration_smoke",submissionKey:key,revision:1}},
  {tableId:"intake_submissions",rowId:receipt,data:{teamId,ref:"AG-"+randomUUID(),submissionKey:key,kind:"employer",payloadFingerprint:key,status:"received",source:"integration_smoke",policyVersion:"synthetic-only",employerLeadId:subject}},
  {tableId:"consent_records",rowId:randomUUID(),data:{teamId,subjectType:"employer_lead",subjectId:subject,purpose:"hiring_request_processing",policyVersion:"synthetic-only",grantedAt:now,source:"integration_smoke",status:"granted"}},
  {tableId:"audit_logs",rowId:randomUUID(),data:{actorType:"guest",action:"integration.smoke",resourceType:"intake_submission",resourceId:receipt,outcome:"allowed",correlationId:randomUUID(),occurredAt:now}},
  {tableId:"notification_outbox",rowId:randomUUID(),data:{teamId,eventKey:"integration:"+receipt,channel:"guest_email",recipientRef:subject,templateKey:"intake_confirmation",payloadRef:receipt,status:"blocked_provider",attempts:0,nextAttemptAt:now,lastErrorCode:"SYNTHETIC_TEST"}},
];
let tx;
const get=({tableId,rowId})=>tables.getRow({databaseId,tableId,rowId});
const assertMissing=record=>assert.rejects(get(record),error=>error?.code===404);
async function begin(){const result=await tables.createTransaction({ttl:120});assert.ok(result.$id);tx=result.$id;}
async function stage(){for(const row of records)await tables.createRow({databaseId,...row,permissions:[],transactionId:tx});}
async function close(commit){const result=await tables.updateTransaction({transactionId:tx,...(commit?{commit:true}:{rollback:true})});if(commit)assert.equal(result.status,"committed");tx=undefined;}
try{
  await begin();await stage();
  for(const row of records)await assertMissing(row);
  await close(false);
  for(const row of records)await assertMissing(row);
  await begin();await stage();await close(true);
  for(const row of records){const actual=await get(row);assert.equal(actual.$id,row.rowId);assert.deepEqual(actual.$permissions,[]);}
  const ledger=await tables.listRows({databaseId,tableId:"consent_records",queries:[Query.equal("teamId",teamId),Query.equal("subjectId",subject),Query.equal("purpose","hiring_request_processing"),Query.limit(10)],ttl:0,total:true});
  assert.equal(ledger.total,1);assert.equal(ledger.rows[0].status,"granted");
  console.log("PASS: real staging transaction isolation, rollback, commit, private rows and consent index.");
}catch(error){console.error("Intake smoke FAILED (safe status):",error?.code??error?.name??"unknown");process.exitCode=1;}
finally{
  if(tx)try{await close(false);}catch{console.error("Unresolved test transaction; inspect staging, allow TTL expiry.");process.exitCode=1;}
  for(const {tableId,rowId} of records){
    try{await tables.deleteRow({databaseId,tableId,rowId});}
    catch(error){if(error?.code!==404){console.error("Test cleanup not confirmed:",tableId,rowId);process.exitCode=1;}}
  }
}

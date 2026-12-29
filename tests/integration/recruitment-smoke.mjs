import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Client,TablesDB } from "node-appwrite";
// Real provider concurrency test; explicitly isolated existing Appwrite project.
// No server install, real candidate data, external delivery or production writes.
const e=process.env,required=["APPWRITE_ENDPOINT","APPWRITE_PROJECT_ID","APPWRITE_DATABASE_ID","APPWRITE_STAFF_TEAM_ID","APPWRITE_RUNTIME_API_KEY","APPWRITE_TEST_PROJECT_ID"];
if(required.some(k=>!e[k])||e.APPWRITE_TEST_PROJECT_ID!==e.APPWRITE_PROJECT_ID||e.APPWRITE_RECRUITMENT_TEST_ONLY!=="true"){
  console.error("Refused: explicitly configure isolated staging project and APPWRITE_RECRUITMENT_TEST_ONLY=true.");process.exit(1);
}
const endpoint=new URL(e.APPWRITE_ENDPOINT);
if(endpoint.protocol!=="https:"||!endpoint.pathname.replace(/\/$/,"").endsWith("/v1")||endpoint.username||endpoint.password||endpoint.search||endpoint.hash)throw Error("Invalid endpoint");
const tables=new TablesDB(new Client().setEndpoint(endpoint.href.replace(/\/$/,"")).setProject(e.APPWRITE_PROJECT_ID).setKey(e.APPWRITE_RUNTIME_API_KEY));
const databaseId=e.APPWRITE_DATABASE_ID,tableId="hiring_requirements",rowId=randomUUID(),base={databaseId,tableId,rowId};
const txs=new Set();let attemptedCreate=false;
try{
  attemptedCreate=true;
  await tables.createRow({...base,permissions:[],data:{teamId:e.APPWRITE_STAFF_TEAM_ID,ownerId:"synthetic-test",organizationId:randomUUID(),employerLeadId:randomUUID(),revision:1,title:"Synthetic isolated concurrency test",disciplineId:"bim",openings:1,filledCount:0,city:"Synthetic",urgency:"flexible",status:"active",agreementRef:"SYNTHETIC-TEST"}});
  for(let i=0;i<2;i++){const tx=await tables.createTransaction({ttl:120});assert.ok(tx.$id);txs.add(tx.$id);}
  const ids=[...txs];
  // Both transactions see and stage a write against the same original revision.
  for(const transactionId of ids){
    const row=await tables.getRow({...base,transactionId});assert.equal(row.revision,1);
    await tables.updateRow({...base,transactionId,permissions:[],data:{revision:2,filledCount:1,status:"filled"}});
  }
  const first=await tables.updateTransaction({transactionId:ids[0],commit:true});assert.equal(first.status,"committed");txs.delete(ids[0]);
  let secondCommitted=false;
  try{const result=await tables.updateTransaction({transactionId:ids[1],commit:true});secondCommitted=result.status==="committed";}catch(error){assert.equal(error?.code,409,"Expected provider transaction conflict");}
  assert.equal(secondCommitted,false,"Provider must reject a concurrent stale write");
  const row=await tables.getRow(base);assert.equal(row.filledCount,1);assert.equal(row.revision,2);assert.deepEqual(row.$permissions,[]);
  console.log("PASS: real staging transaction conflict and private mandate capacity row.");
}catch(error){console.error("Recruitment integration smoke FAILED (safe status):",error?.code??error?.name??"unknown");process.exitCode=1;}
finally{
  for(const transactionId of txs)try{await tables.updateTransaction({transactionId,rollback:true});}catch{/* TTL expiry; inspect only isolated project */}
  if(attemptedCreate)try{await tables.deleteRow(base);}catch(error){if(error?.code!==404){console.error("Test cleanup not confirmed:",rowId);process.exitCode=1;}}
}

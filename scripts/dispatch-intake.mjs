import { Client,TablesDB,Messaging,Teams,Users,Query } from "node-appwrite";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { dueStates,isDue,maxAttempts,providerOutcome,retryDelay,stableId } from "./outbox-policy.mjs";
import { find } from "./appwrite-schema.mjs";

const env=process.env,apply=process.argv.includes("--apply");
const id=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/);
const rowSchema=z.object({
  $id:id,teamId:id,eventKey:z.string(),channel:z.enum(["staff_email","guest_email"]),recipientRef:id,
  templateKey:z.string(),payloadRef:id,status:z.string(),attempts:z.number().int().nonnegative(),nextAttemptAt:z.string(),
  leaseUntil:z.string().nullish(),leaseToken:z.string().nullish(),providerMessageId:id.nullish(),
});
const membershipSchema=z.object({userId:id,teamId:id,confirm:z.boolean(),roles:z.array(z.string())});
const endpoint=z.url().safeParse(env.APPWRITE_ENDPOINT);
function validConfig(){
  if(!endpoint.success||!id.safeParse(env.APPWRITE_PROJECT_ID).success||!id.safeParse(env.APPWRITE_DATABASE_ID).success||!id.safeParse(env.APPWRITE_STAFF_TEAM_ID).success||!env.APPWRITE_NOTIFICATION_API_KEY||env.APPWRITE_NOTIFICATION_API_KEY===env.APPWRITE_API_KEY||env.APPWRITE_NOTIFICATION_API_KEY===env.APPWRITE_RUNTIME_API_KEY||env.APPWRITE_NOTIFICATION_API_KEY===env.APPWRITE_AUTH_API_KEY||env.APPWRITE_NOTIFICATION_API_KEY===env.APPWRITE_PROVISIONING_API_KEY)return false;
  const url=new URL(endpoint.data);
  return url.protocol==="https:"&&url.pathname.replace(/\/$/,"").endsWith("/v1")&&!url.username&&!url.password&&!url.search&&!url.hash;
}
let tables,messaging,teams,users;
const databaseId=env.APPWRITE_DATABASE_ID,teamId=env.APPWRITE_STAFF_TEAM_ID,tableId="notification_outbox";
const db=(extra={})=>({databaseId,tableId,...extra});
const getRow=(table,rowId,transactionId)=>tables.getRow({databaseId,tableId:table,rowId,...(transactionId?{transactionId}:{})});

function validEvent(row){
  const suffix=row.channel==="staff_email"?"staff":"guest";
  return row.teamId===teamId&&row.eventKey==="intake:"+row.payloadRef+":"+suffix&&row.$id===stableId(row.payloadRef+":"+suffix)&&
    row.templateKey===(suffix==="staff"?"intake_received":"intake_confirmation")&&(suffix!=="staff"||row.recipientRef===teamId);
}
async function transaction(work){
  const tx=(await tables.createTransaction({ttl:120})).$id;
  if(!id.safeParse(tx).success)throw new Error("Missing transaction identity");
  let attempted=false;
  try{
    const result=await work(tx);
    if(!result){await tables.updateTransaction({transactionId:tx,rollback:true});return null;}
    attempted=true;
    const committed=await tables.updateTransaction({transactionId:tx,commit:true});
    if(committed.status!=="committed")throw new Error("Unconfirmed transaction");
    return result;
  }catch(error){
    if(!attempted)try{await tables.updateTransaction({transactionId:tx,rollback:true});}catch{/* TTL expiry */}
    throw error;
  }
}
async function claim(rowId){
  return transaction(async tx=>{
    const row=rowSchema.parse(await getRow(tableId,rowId,tx)),now=Date.now();
    if(!validEvent(row)||!isDue(row,now))return null;
    if(row.channel==="guest_email"&&env.AEC_GUEST_EMAIL_VERIFIED!=="true")return null;
    if(row.attempts>=maxAttempts){
      await tables.updateRow(db({rowId,transactionId:tx,permissions:[],data:{status:"reconcile_required",lastErrorCode:"ATTEMPT_LIMIT"}}));
      return {kind:"limit"};
    }
    const leaseToken=randomUUID(),leaseUntil=new Date(now+180000).toISOString();
    const providerMessageId=stableId("aec-mail:"+row.$id);
    if(row.providerMessageId&&row.providerMessageId!==providerMessageId)throw new Error("Unexpected provider message identity");
    await tables.updateRow(db({rowId,transactionId:tx,permissions:[],data:{status:"leased",leaseToken,leaseUntil,nextAttemptAt:leaseUntil,attempts:row.attempts+1,providerMessageId}}));
    return {kind:"lease",row:{...row,leaseToken,leaseUntil,attempts:row.attempts+1,providerMessageId}};
  });
}
async function finalize(row,status,errorCode){
  return transaction(async tx=>{
    const latest=rowSchema.parse(await getRow(tableId,row.$id,tx));
    if(!validEvent(latest)||latest.$id!==row.$id||latest.status!=="leased"||latest.leaseToken!==row.leaseToken||latest.providerMessageId!==row.providerMessageId)return null;
    const nextAttemptAt=new Date(Date.now()+retryDelay(row.attempts)).toISOString();
    await tables.updateRow(db({rowId:row.$id,transactionId:tx,permissions:[],data:{status,leaseToken:null,leaseUntil:null,nextAttemptAt,lastErrorCode:errorCode??null}}));
    return {status};
  });
}
async function staffRecipients(){
  const result=await teams.listMemberships({teamId,queries:[Query.equal("confirm",true),Query.limit(100)],total:true});
  if(result.total!==result.memberships.length)throw new Error("Membership pagination requires review");
  const ids=[];
  for(const raw of result.memberships){
    const m=membershipSchema.parse(raw);
    if(m.teamId!==teamId||!m.confirm||!m.roles.includes("manager")||result.memberships.filter(other=>other.userId===m.userId).length!==1)continue;
    const p=await find(()=>getRow("staff_profiles",m.userId));
    if(!p||p.$id!==m.userId||p.authUserId!==m.userId||p.teamId!==teamId||p.active!==true)continue;
    const user=await users.get({userId:m.userId});
    if(user.$id===m.userId&&user.status===true&&user.emailVerification===true)ids.push(m.userId);
  }
  if(!ids.length||ids.length>20)return null;
  return [...new Set(ids)];
}
async function guestRecipient(row,receipt){
  const kinds={employer:["employer_leads","employerLeadId","employer_lead","hiring_request_processing"],professional:["professionals","createdProfessionalId","professional","recruitment_processing"],contact:["contact_inquiries","contactInquiryId","contact_inquiry","contact_request_processing"]};
  const map=kinds[receipt.kind];
  if(!Array.isArray(map))return null;
  const [subjectTable,linkField,subjectType,purpose]=map;
  if(receipt[linkField]!==row.recipientRef)return null;
  const subject=await getRow(subjectTable,row.recipientRef);
  if(subject.$id!==row.recipientRef||subject.teamId!==teamId)return null;
  const result=await tables.listRows({databaseId,tableId:"consent_records",queries:[Query.equal("teamId",teamId),Query.equal("subjectId",row.recipientRef),Query.equal("purpose",purpose),Query.limit(10)],total:true,ttl:0});
  // Deny on any withdrawal, ambiguous grant or missing/invalid history.
  if(result.total!==1||result.rows.length!==1)return null;
  const grant=result.rows[0];
  if(grant.teamId!==teamId||grant.subjectType!==subjectType||grant.subjectId!==row.recipientRef||grant.purpose!==purpose||grant.status!=="granted"||grant.scopeRef||!Number.isFinite(Date.parse(grant.grantedAt))||Date.parse(grant.grantedAt)>Date.now()||grant.eventOf||grant.withdrawnAt)return null;
  const email=z.email().safeParse(subject.email);
  return email.success?email.data:null;
}
async function dispatch(row){
  // Stable provider ID; after timeouts reconcile before retrying the same ID.
  let message=await find(()=>messaging.getMessage({messageId:row.providerMessageId}));
  if(!message){
    const receipt=await getRow("intake_submissions",row.payloadRef);
    if(receipt.$id!==row.payloadRef||receipt.teamId!==teamId)return finalize(row,"permanently_failed","SCOPE_MISMATCH");
    let recipients,subject,content;
    if(row.channel==="staff_email"){
      const ids=await staffRecipients();
      if(!ids)return finalize(row,"retry_wait","NO_APPROVED_RECIPIENT");
      recipients={users:ids};subject="New AEC Guild intake";content="A new recruitment or contact request is available in the AEC Guild staff workspace. Sign in to review it.";
    }else{
      const email=await guestRecipient(row,receipt);
      if(!email)return finalize(row,"cancelled","CONSENT_OR_SCOPE_UNAVAILABLE");
      recipients={emails:[email]};subject="AEC Guild submission receipt";content="A request was received using this email address. It will be reviewed. No placement or verification is confirmed. If you did not submit it, contact AEC Guild.";
    }
    try{message=await messaging.createEmail({messageId:row.providerMessageId,subject,content,...recipients,draft:false,html:false});}
    catch(error){
      // A create may already have succeeded. Never invent a new message ID.
      message=await find(()=>messaging.getMessage({messageId:row.providerMessageId}));
      if(!message)return finalize(row,"retry_wait",error?.code===429?"PROVIDER_RATE_LIMIT":"PROVIDER_UNCONFIRMED");
    }
  }
  if(message.$id!==row.providerMessageId||message.providerType!=="email")return finalize(row,"reconcile_required","PROVIDER_ID_MISMATCH");
  const outcome=providerOutcome(message);
  return finalize(row,outcome,outcome==="partial_failure"||outcome==="permanently_failed"?"PROVIDER_FAILURE":undefined);
}
try{
  if(!validConfig())throw new Error("Incomplete or unsafe notification config");
  if(apply&&(!["AEC_NOTIFICATION_ENABLED","AEC_OUTBOX_VERIFIED"].every(k=>env[k]==="true")||!process.argv.includes("--confirm-project="+env.APPWRITE_PROJECT_ID)))throw new Error("Explicit worker enablement and project confirmation required");
  const client=new Client().setEndpoint(new URL(endpoint.data).href.replace(/\/$/,"")).setProject(env.APPWRITE_PROJECT_ID).setKey(env.APPWRITE_NOTIFICATION_API_KEY);
  tables=new TablesDB(client);messaging=new Messaging(client);teams=new Teams(client);users=new Users(client);
  const result=await tables.listRows(db({queries:[Query.equal("teamId",teamId),Query.equal("status",dueStates),Query.lessThanEqual("nextAttemptAt",new Date().toISOString()),Query.limit(20)],total:false,ttl:0}));
  if(!apply){console.log("Due events in first batch (read-only):",result.rows.length);process.exitCode=0;}
  else{
    let processed=0;
    for(const raw of result.rows){
      try{
        const row=rowSchema.parse(raw);
        const lease=await claim(row.$id);
        if(lease?.kind!=="lease")continue;
        await dispatch(lease.row);
        processed++;
      }catch{/* A failed/ambiguous worker retains its lease until bounded expiry. No PII logs. */console.error("Outbox item not confirmed; inspect restricted provider state.");process.exitCode=1;}
    }
    console.log("Processed outbox events:",processed);
  }
}catch(error){console.error("Worker stopped. Review configuration, scope and provider availability. Status:",error?.code??"unconfirmed");process.exitCode=1;}

import "server-only";
import {z} from "zod";
import {Query} from "node-appwrite";
import {createHash,randomUUID} from "node:crypto";
import {appwriteId,type StaffIdentity} from "@/domains/identity/staff";
import {stableRowId} from "@/domains/intake/plan";
import {notificationMonitorEnabled} from "@/config/verification-env";
import {getAuthConfig} from "@/config/appwrite-env";
import {currentStaff} from "@/server/auth/session";
import {authorize} from "@/server/authorization/policy";
import {createRuntimeClient} from "@/server/appwrite/clients";
import {providerCode} from "@/server/auth/resolve";
import {audit} from "@/server/security/audit";
import type {DB} from "@/server/recruitment/data";
const statuses=["pending","leased","retry_wait","provider_queued","sent","permanently_failed","partial_failure","reconcile_required","blocked_provider","cancelled"] as const;
const rowSchema=z.object({$id:appwriteId,teamId:appwriteId,eventKey:z.string(),channel:z.enum(["staff_email","guest_email"]),recipientRef:appwriteId,templateKey:z.string(),payloadRef:appwriteId,status:z.enum(statuses),attempts:z.number().int().min(0).max(100),nextAttemptAt:z.iso.datetime({offset:true}),leaseUntil:z.iso.datetime({offset:true}).nullish(),leaseToken:z.string().nullish(),providerMessageId:appwriteId.nullish(),lastErrorCode:z.string().nullish()});
type Outbox=z.infer<typeof rowSchema>;
export const retrySchema=z.strictObject({action:z.literal("retry_intake_notification"),op:z.uuid(),id:appwriteId,revision:z.number().int().min(1).max(7),expectedNextAttemptAt:z.iso.datetime({offset:true})});
type Retry=z.infer<typeof retrySchema>;
const own=(actor:StaffIdentity)=>authorize(actor,"notifications.read",{confirmedTeamAccess:true});
function validEvent(row:Outbox,teamId:string){
  const suffix=row.channel==="staff_email"?"staff":"guest";
  return row.teamId===teamId&&row.eventKey==="intake:"+row.payloadRef+":"+suffix&&row.$id===stableRowId(row.payloadRef+":"+suffix)&&row.templateKey===(suffix==="staff"?"intake_received":"intake_confirmation")&&(suffix!=="staff"||row.recipientRef===teamId);
}
export function canRetry(row:Outbox,now:number){
  // No blind re-send, no reset of attempts, no rate-limit bypass, no override of
  // ambiguous/failed deliveries. Only retry staff delivery when recipients have been corrected.
  return row.channel==="staff_email"&&row.status==="retry_wait"&&row.lastErrorCode==="NO_APPROVED_RECIPIENT"&&row.attempts>0&&row.attempts<8&&!row.leaseToken&&!row.leaseUntil&&row.providerMessageId===stableRowId("aec-mail:"+row.$id)&&Date.parse(row.nextAttemptAt)>now;
}
async function ctx(){
  const config=getAuthConfig(process.env);
  if(!config||!notificationMonitorEnabled(process.env))return null;
  const s=await currentStaff();if(s.status!=="authenticated"||s.actor.teamId!==config.APPWRITE_STAFF_TEAM_ID||!own(s.actor))return null;
  return {actor:s.actor,db:createRuntimeClient(),config};
}
export async function listNotifications(page:number){
  const c=await ctx();if(!c)return null;const {actor,db}=c,p=Number.isInteger(page)&&page>=1&&page<=100?page:1,now=Date.now();
  const result=await db.tables.listRows({databaseId:db.databaseId,tableId:"notification_outbox",queries:[Query.equal("teamId",actor.teamId),Query.limit(20),Query.offset((p-1)*20),Query.orderDesc("$createdAt")],total:false,ttl:0});
  const rows=result.rows.flatMap(raw=>{const parsed=rowSchema.safeParse(raw);if(!parsed.success||!validEvent(parsed.data,actor.teamId))return [];const r=parsed.data;return [{id:r.$id,channel:r.channel,status:r.status,attempts:r.attempts,nextAttemptAt:r.nextAttemptAt,canRetry:canRetry(r,now)}];});
  await audit({actorId:actor.userId,action:"notifications.read",resourceType:"notification_outbox",outcome:"allowed"});
  return {rows,page:p,hasNext:result.rows.length===20&&p<100};
}
type Result={kind:"saved"|"replayed"|"denied"|"conflict"|"blocked"|"unconfirmed"};
export async function expedite(db:DB,actor:StaffIdentity,c:Retry,now=Date.now()):Promise<Result>{
  if(!own(actor))return {kind:"denied"};
  const receiptId=stableRowId("notification-retry:"+actor.teamId+":"+actor.userId+":"+c.op);
  const fingerprint=createHash("sha256").update(JSON.stringify([c.id,c.revision,c.expectedNextAttemptAt])).digest("hex");
  async function receipt():Promise<Result|null>{try{
      const r=await db.tables.getRow({databaseId:db.databaseId,tableId:"recruitment_events",rowId:receiptId});
      return r.$id===receiptId&&r.teamId===actor.teamId&&r.actorId===actor.userId&&r.operationKey===c.op&&r.action==="notification.retry"&&r.entityId===c.id&&r.fingerprint===fingerprint?{kind:"replayed"}:{kind:"conflict"};
    }catch(e){if(providerCode(e)===404)return null;throw e;}}
  try{
    const prior=await receipt();if(prior)return prior;
    const tx=(await db.tables.createTransaction({ttl:60})).$id;let attempted=false;
    try{
      const parsed=rowSchema.safeParse(await db.tables.getRow({databaseId:db.databaseId,tableId:"notification_outbox",rowId:c.id,transactionId:tx}));
      if(!parsed.success||parsed.data.$id!==c.id||!validEvent(parsed.data,actor.teamId)){await db.tables.updateTransaction({transactionId:tx,rollback:true});return {kind:"denied"};}
      const r=parsed.data;
      if(r.attempts!==c.revision||Date.parse(r.nextAttemptAt)!==Date.parse(c.expectedNextAttemptAt)){await db.tables.updateTransaction({transactionId:tx,rollback:true});return {kind:"conflict"};}
      if(!canRetry(r,now)){await db.tables.updateTransaction({transactionId:tx,rollback:true});return {kind:"blocked"};}
      const date=new Date(now).toISOString();
      await db.tables.updateRow({databaseId:db.databaseId,tableId:"notification_outbox",rowId:r.$id,transactionId:tx,permissions:[],data:{nextAttemptAt:date}});
      await db.tables.createRow({databaseId:db.databaseId,tableId:"recruitment_events",rowId:receiptId,transactionId:tx,permissions:[],data:{teamId:actor.teamId,actorId:actor.userId,action:"notification.retry",entityType:"notification_outbox",entityId:r.$id,operationKey:c.op,fingerprint,occurredAt:date}});
      await db.tables.createRow({databaseId:db.databaseId,tableId:"audit_logs",rowId:stableRowId("audit:"+receiptId),transactionId:tx,permissions:[],data:{actorType:"staff",actorId:actor.userId,action:"notification.retry",resourceType:"notification_outbox",resourceId:r.$id,outcome:"allowed",occurredAt:date,correlationId:randomUUID()}});
      attempted=true;if((await db.tables.updateTransaction({transactionId:tx,commit:true})).status!=="committed")throw Error("Unconfirmed");
    }catch(e){if(!attempted)try{await db.tables.updateTransaction({transactionId:tx,rollback:true});}catch{/* TTL */}
      const prior=await receipt();if(prior)return prior;if(providerCode(e)===404)return {kind:"denied"};if(providerCode(e)===409)return {kind:"conflict"};return {kind:"unconfirmed"};}
    return (await receipt())?.kind==="replayed"?{kind:"saved"}:{kind:"unconfirmed"};
  }catch{return {kind:"unconfirmed"};}
}
export async function retryNotification(command:Retry){const c=await ctx();return c?expedite(c.db,c.actor,command):{kind:"denied" as const};}

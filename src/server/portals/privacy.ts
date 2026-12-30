import "server-only";
import { Query } from "node-appwrite";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { consentRow,currentGrant,type ConsentScope } from "@/domains/governance/consent";
import { receiptPattern,stableRowId } from "@/domains/intake/plan";
import type { DB } from "@/server/recruitment/data";
import type { PortalIdentity } from "./session";
import { employerReceipt,ownCandidate,txParams,validPortal } from "./account-scope";
export const privacyInput=z.strictObject({reference:z.union([z.literal("candidate"),z.string().regex(receiptPattern)]),purpose:z.enum(["processing","marketing"]),confirm:z.literal("yes")});
type Input=z.infer<typeof privacyInput>;
const ledgerRow=consentRow.extend({$permissions:z.array(z.string()).length(0)});
async function target(db:DB,actor:PortalIdentity,teamId:string,input:Input,tx?:string){
  if(validPortal(actor,"candidate")&&input.reference==="candidate"){
    const row=await ownCandidate(db,actor,teamId,tx);
    if(row)return {scope:{teamId,subjectType:"professional",subjectId:row.$id,purpose:input.purpose==="marketing"?"marketing":"recruitment_processing"} satisfies ConsentScope,table:"professionals",revision:row.revision??1};
  }else if(validPortal(actor,"employer")&&input.reference!=="candidate"){
    const own=await employerReceipt(db,teamId,input.reference,actor.userId,tx);
    if(own)return {scope:{teamId,subjectType:"employer_lead",subjectId:own.lead.$id,purpose:input.purpose==="marketing"?"marketing":"hiring_request_processing"} satisfies ConsentScope,table:"employer_leads",revision:own.lead.revision??1};
  }
  return null;
}
/** An empty or malformed ledger is unknown, not evidence of successful withdrawal. */
async function state(db:DB,scope:ConsentScope,tx?:string){
  const results=await db.tables.listRows({databaseId:db.databaseId,tableId:"consent_records",queries:[Query.equal("teamId",scope.teamId),Query.equal("subjectId",scope.subjectId),Query.equal("purpose",scope.purpose),Query.limit(3)],total:true,ttl:0,...txParams(tx)});
  if(results.total!==results.rows.length)return {kind:"unknown" as const};
  const parsed=z.array(ledgerRow).safeParse(results.rows);
  if(!parsed.success)return {kind:"unknown" as const};
  const rows=parsed.data;
  const grant=currentGrant(rows,scope);
  if(grant)return {kind:"active" as const,grant};
  if(!rows.length)return {kind:"none" as const};
  if(rows.length===2){
    const g=currentGrant(rows.filter(row=>row.status==="granted"),scope),w=rows.find(row=>row.status==="withdrawn");
    if(g&&w&&w.$id===stableRowId("withdrawal:"+g.$id)&&w.teamId===scope.teamId&&w.subjectId===scope.subjectId&&w.subjectType===scope.subjectType&&w.purpose===scope.purpose&&!w.scopeRef&&w.policyVersion===g.policyVersion&&w.eventOf===g.$id&&!w.grantedAt&&w.withdrawnAt&&Date.parse(w.withdrawnAt)>=Date.parse(g.grantedAt!)&&Date.parse(w.withdrawnAt)<=Date.now())return {kind:"withdrawn" as const};
  }
  return {kind:"unknown" as const};
}
export async function portalConsentState(db:DB,actor:PortalIdentity,teamId:string,input:Input){
  const t=await target(db,actor,teamId,input);
  return t?(await state(db,t.scope)).kind:"unavailable" as const;
}
export async function withdrawPortalConsent(db:DB,actor:PortalIdentity,teamId:string,input:Input){
  if(!privacyInput.safeParse(input).success)return "denied" as const;
  const {tables,databaseId}=db;
  let tx:string|undefined,attempted=false;
  try{
    tx=(await tables.createTransaction({ttl:120})).$id;if(!tx)throw Error("Missing transaction");
    const t=await target(db,actor,teamId,input,tx);
    if(!t){await tables.updateTransaction({transactionId:tx,rollback:true});return "denied" as const;}
    const prior=await state(db,t.scope,tx);
    if(prior.kind!=="active"){
      await tables.updateTransaction({transactionId:tx,rollback:true});
      return prior.kind==="withdrawn"?"withdrawn" as const:prior.kind==="none"?"no-grant" as const:"unconfirmed" as const;
    }
    if(t.revision>=2147483647){await tables.updateTransaction({transactionId:tx,rollback:true});return "unconfirmed" as const;}
    const grant=prior.grant,withdrawalId=stableRowId("withdrawal:"+grant.$id),date=new Date().toISOString();
    await tables.createRow({databaseId,tableId:"consent_records",rowId:withdrawalId,permissions:[],transactionId:tx,data:{...t.scope,policyVersion:grant.policyVersion,status:"withdrawn",withdrawnAt:date,eventOf:grant.$id,source:"portal_self_service",recordedBy:actor.userId,reasonCode:"account_authenticated"}});
    if(input.purpose==="processing")await tables.updateRow({databaseId,tableId:t.table,rowId:t.scope.subjectId,permissions:[],transactionId:tx,data:{revision:t.revision+1}});
    await tables.createRow({databaseId,tableId:"audit_logs",rowId:stableRowId("withdraw-audit:"+grant.$id),permissions:[],transactionId:tx,data:{actorType:"portal",actorId:actor.userId,action:"consent.withdraw",resourceType:"consent",resourceId:grant.$id,outcome:"allowed",correlationId:randomUUID(),occurredAt:date}});
    attempted=true;await tables.updateTransaction({transactionId:tx,commit:true});
  }catch{if(tx&&!attempted)try{await tables.updateTransaction({transactionId:tx,rollback:true});}catch{/* TTL */}}
  // Confirm the exact owned scope outside the transaction, including lost responses.
  try{return (await portalConsentState(db,actor,teamId,input))==="withdrawn"?"withdrawn" as const:"unconfirmed" as const;}catch{return "unconfirmed" as const;}
}

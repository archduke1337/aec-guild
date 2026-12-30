import "server-only";
import { Query } from "node-appwrite";
import { currentStaff } from "@/server/auth/session";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { getCommercialReadConfig,getCommercialWriteConfig } from "@/config/commercial-env";
import { appwriteId } from "@/domains/identity/staff";
import { caseRow,type CommercialCase } from "@/domains/commercial/contracts";
import { mayReadCommercial,allowedCommercial,readCase,readCommercialEvents,ledgerMatches } from "./commands";
import { audit } from "@/server/security/audit";
const dto=(r:CommercialCase)=>({id:r.$id,revision:r.revision,organization:r.organizationName,mandate:r.mandateTitle,status:r.status,feePaise:r.feePaise,invoicePaise:r.invoicePaise??null,paidPaise:r.paidPaise,outstandingPaise:r.invoicePaise?r.invoicePaise-r.paidPaise:null,joiningDate:r.joiningDate});
async function context(){
  if(!getCommercialReadConfig(process.env))return null;
  const session=await currentStaff();if(session.status!=="authenticated"||!mayReadCommercial(session.actor))return null;
  return {actor:session.actor,db:createRuntimeClient(),write:!!getCommercialWriteConfig(process.env)};
}
export async function listCommercialCases(page=1){
  const ctx=await context();if(!ctx)return null;
  const p=Number.isInteger(page)&&page>=1&&page<=100?page:1;
  const result=await ctx.db.tables.listRows({databaseId:ctx.db.databaseId,tableId:"commercial_cases",queries:[Query.equal("teamId",ctx.actor.teamId),Query.orderDesc("$createdAt"),Query.offset((p-1)*25),Query.limit(26)],total:false,ttl:0});
  const rows=result.rows.slice(0,25).map(row=>caseRow.parse(row)).filter(row=>row.teamId===ctx.actor.teamId).map(dto);
  await audit({actorId:ctx.actor.userId,action:"commercial.read",resourceType:"commercial_case",outcome:"allowed"});
  return {rows,page:p,hasNext:result.rows.length>25&&p<100};
}
export async function getCommercialCase(id:string){
  const ctx=await context();if(!ctx||!appwriteId.safeParse(id).success)return null;
  const row=await readCase(ctx.db,ctx.actor.teamId,id);if(!row)return null;
  let events:Awaited<ReturnType<typeof readCommercialEvents>>=[],reconciled=false;
  try{
    events=await readCommercialEvents(ctx.db,ctx.actor.teamId,id);
    reconciled=ledgerMatches(row,events);
  }catch{/* No mutation controls on an unreconciled record. */}
  await audit({actorId:ctx.actor.userId,action:"commercial.read",resourceType:"commercial_case",resourceId:id,outcome:"allowed"});
  return {...dto(row),agreementRef:row.agreementRef,joiningRef:row.joiningRef,invoiceRef:row.invoiceRef??null,reconciled,events:reconciled?events.map(e=>({id:e.$id,action:e.action,reference:e.reference,amountPaise:e.amountPaise,occurredAt:e.occurredAt})):[],canInvoice:reconciled&&ctx.write&&row.status==="confirmed"&&ctx.actor.userId!==row.confirmedBy&&allowedCommercial(ctx.actor,"invoice"),canRecordPayment:reconciled&&ctx.write&&(row.status==="invoiced"||row.status==="partially_paid")&&allowedCommercial(ctx.actor,"payment")};
}

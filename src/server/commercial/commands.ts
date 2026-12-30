import "server-only";
import {createHash,randomUUID} from "node:crypto";
import {Query} from "node-appwrite";
import {caseId,caseRow,commercialCommand,commercialEvent,type CommercialCommand,type CommercialCase} from "@/domains/commercial/contracts";
import {stableRowId} from "@/domains/intake/plan";
import type {StaffIdentity} from "@/domains/identity/staff";
import {authorize,type Action} from "@/server/authorization/policy";
import {Data,check,Rejected,type DB} from "@/server/recruitment/data";
import {providerCode} from "@/server/auth/resolve";
import {readPrivate,txParams} from "@/server/portals/account-scope";
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const actions={confirm:"commercial.confirm",invoice:"commercial.invoice",payment:"commercial.payment"} satisfies Record<CommercialCommand["action"],Action>;
export const allowedCommercial=(actor:StaffIdentity,action:CommercialCommand["action"])=>authorize(actor,actions[action],{confirmedTeamAccess:true});
export const mayReadCommercial=(actor:StaffIdentity)=>authorize(actor,"commercial.read",{confirmedTeamAccess:true});
const eventId=(teamId:string,op:string)=>stableRowId(JSON.stringify(["commercial-event",teamId,op]));
const refKey=(action:CommercialCommand["action"],id:string,reference:string)=>hash(JSON.stringify([action,...(action==="confirm"?[id]:[]),reference.trim().toLowerCase()]));
export async function readCase(db:DB,teamId:string,id:string,tx?:string){
  const parsed=caseRow.safeParse(await readPrivate(db,"commercial_cases",id,tx));
  return parsed.success&&parsed.data.$id===id&&parsed.data.teamId===teamId?parsed.data:null;
}
async function priorEvent(db:DB,teamId:string,op:string){
  const raw=await readPrivate(db,"commercial_events",eventId(teamId,op));
  if(!raw)return null;const p=commercialEvent.safeParse(raw);
  return p.success&&p.data.$id===eventId(teamId,op)&&p.data.teamId===teamId&&p.data.operationKey===op?p.data:false;
}
/** Payment ledger must exactly reconcile with the stored balance. No silent
 * correction or rounding; oversized/corrupt histories require an operator. */
export async function readCommercialEvents(db:DB,teamId:string,id:string,tx?:string){
  const result=await db.tables.listRows({databaseId:db.databaseId,tableId:"commercial_events",queries:[Query.equal("teamId",teamId),Query.equal("caseId",id),Query.limit(53)],total:true,ttl:0,...txParams(tx)});
  check(result.total===result.rows.length&&result.rows.length<=52,"blocked");
  const rows=result.rows.map(r=>commercialEvent.parse(r));
  check(rows.every(r=>r.teamId===teamId&&r.caseId===id&&r.$id===eventId(teamId,r.operationKey)&&r.referenceKey===refKey(r.action,id,r.reference)),"blocked");
  check(new Set(rows.map(r=>r.revision)).size===rows.length,"blocked");
  return rows.sort((a,b)=>a.revision-b.revision);
}
/** A single reconciliation predicate for both reads and mutations. */
export function ledgerMatches(row:CommercialCase,events:Awaited<ReturnType<typeof readCommercialEvents>>){
  const first=events[0],invoice=events[1];
  if(!first||events.length!==row.revision||!events.every((e,i)=>e.revision===i+1&&e.teamId===row.teamId&&e.caseId===row.$id))return false;
  if(first.action!=="confirm"||first.amountPaise!==row.feePaise||first.reference!==row.joiningRef||first.actorId!==row.confirmedBy)return false;
  if(row.status==="confirmed")return events.length===1;
  return !!invoice&&invoice.action==="invoice"&&invoice.amountPaise===row.invoicePaise&&invoice.reference===row.invoiceRef&&invoice.actorId===row.invoicedBy&&invoice.actorId!==first.actorId&&events.slice(2).every(e=>e.action==="payment")&&events.slice(2).reduce((sum,e)=>sum+e.amountPaise,0)===row.paidPaise;
}
type Result={kind:"saved"|"replayed";id:string}|{kind:"denied"|"conflict"|"blocked"|"invalid"|"unconfirmed"};
export async function executeCommercial(db:DB,actor:StaffIdentity,input:CommercialCommand,now=Date.now):Promise<Result>{
  const parsed=commercialCommand.safeParse(input);if(!parsed.success)return {kind:"invalid"};
  const c=parsed.data,teamId=actor.teamId;
  if(!allowedCommercial(actor,c.action))return {kind:"denied"};
  const id=c.action==="confirm"?caseId(teamId,c.id):c.id,fingerprint=hash(JSON.stringify(c)),referenceKey=refKey(c.action,id,c.reference);
  const confirm=async():Promise<Result|null>=>{
    const e=await priorEvent(db,teamId,c.op);if(e===null)return null;
    if(!e||e.fingerprint!==fingerprint||e.caseId!==id||e.actorId!==actor.userId||e.action!==c.action)return {kind:"conflict"};
    const row=await readCase(db,teamId,id);
    return row&&row.revision>=e.revision&&ledgerMatches(row,await readCommercialEvents(db,teamId,id))?{kind:"replayed",id}:{kind:"unconfirmed"};
  };
  let tx:string|undefined,attempted=false;
  try{
    const prior=await confirm();if(prior)return prior;
    tx=(await db.tables.createTransaction({ttl:120})).$id;if(!tx)throw Error("Missing transaction");
    const data=new Data(db,actor,tx),clock=now(),date=new Date(clock).toISOString();let next:number;
    const duplicate=await db.tables.listRows({databaseId:db.databaseId,tableId:"commercial_events",queries:[Query.equal("teamId",teamId),Query.equal("action",c.action),Query.equal("referenceKey",referenceKey),Query.limit(1)],total:true,ttl:0,transactionId:tx});
    check(duplicate.total===0&&duplicate.rows.length===0,"conflict");
    if(c.action==="confirm"){
      const s=await data.submission(c.id);
      check(s.row.revision===c.revision,"conflict");
      check(s.row.stage==="hired"&&s.org.legitimacyStatus==="approved"&&!!s.requirement.activatedAt&&s.requirement.agreementRef===c.agreementRef&&s.requirement.filledCount>=1,"blocked");
      const day=(timestamp:number)=>{const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(timestamp);return ["year","month","day"].map(type=>parts.find(p=>p.type===type)?.value).join("-");};
      check(c.joiningDate<=day(clock)&&c.joiningDate>=day(Date.parse(s.requirement.activatedAt)),"invalid");
      check(!await readPrivate(db,"commercial_cases",id,tx),"conflict");
      next=1;
      await data.create("commercial_cases",id,{teamId,submissionId:s.row.$id,requirementId:s.requirement.$id,organizationId:s.org.$id,organizationName:s.org.legalDisplayName,mandateTitle:s.requirement.title,revision:next,status:"confirmed",currency:"INR",feePaise:c.amountPaise,paidPaise:0,agreementRef:c.agreementRef,joiningRef:c.reference,joiningDate:c.joiningDate,confirmedBy:actor.userId,confirmedAt:date});
      await data.fenceReads();
    }else{
      const row=await readCase(db,teamId,id,tx);check(row);check(row.revision===c.revision&&row.revision<2147483647,"conflict");
      const ledger=await readCommercialEvents(db,teamId,id,tx),payments=ledger.filter(e=>e.action==="payment");
      check(ledgerMatches(row,ledger),"blocked");
      next=row.revision+1;
      if(c.action==="invoice"){
        // Independent finance reviewer; a manager+finance user cannot invoice
        // their own placement approval. Amount is externally evidenced total due.
        check(row.status==="confirmed"&&actor.userId!==row.confirmedBy,"blocked");
        await data.patch("commercial_cases",id,{revision:next,status:"invoiced",invoicePaise:c.amountPaise,invoiceRef:c.reference,invoicedBy:actor.userId,invoicedAt:date});
      }else{
        check((row.status==="invoiced"||row.status==="partially_paid")&&row.invoicePaise&&payments.length<50,"blocked");
        const paid=row.paidPaise+c.amountPaise;check(paid<=row.invoicePaise,"invalid");
        await data.patch("commercial_cases",id,{revision:next,status:paid===row.invoicePaise?"paid":"partially_paid",paidPaise:paid});
      }
    }
    await data.create("commercial_events",eventId(teamId,c.op),{teamId,caseId:id,actorId:actor.userId,action:c.action,operationKey:c.op,fingerprint,reference:c.reference,referenceKey,amountPaise:c.amountPaise,revision:next,occurredAt:date});
    await data.create("audit_logs",stableRowId("commercial-audit:"+teamId+":"+c.op),{actorType:"staff",actorId:actor.userId,action:"commercial."+c.action,resourceType:"commercial_case",resourceId:id,outcome:"allowed",correlationId:randomUUID(),occurredAt:date});
    attempted=true;await db.tables.updateTransaction({transactionId:tx,commit:true});
  }catch(e){
    if(tx&&!attempted)try{await db.tables.updateTransaction({transactionId:tx,rollback:true});}catch{/* TTL */}
    try{const prior=await confirm();if(prior)return prior;}catch{/* unconfirmed */}
    return {kind:e instanceof Rejected?e.code:providerCode(e)===409?"conflict":"unconfirmed"};
  }
  try{return (await confirm())?.kind==="replayed"?{kind:"saved",id}:{kind:"unconfirmed"};}catch{return {kind:"unconfirmed"};}
}

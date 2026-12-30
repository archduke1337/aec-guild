import "server-only";
import { Query } from "node-appwrite";
import { z } from "zod";
import { appwriteId as id } from "@/domains/identity/staff";
import { receiptPattern,stableRowId,portalProfessionalId } from "@/domains/intake/plan";
import type { DB } from "@/server/recruitment/data";
import { providerCode } from "@/server/auth/resolve";
import type { PortalIdentity } from "./session";

export const privateRow=z.object({$id:id,teamId:id,$permissions:z.array(z.string()).length(0)});
const owned=privateRow.extend({portalUserId:id,revision:z.number().int().min(1).max(2147483647).nullish()});
const employer=owned.extend({status:z.string(),organizationId:id.nullish()});
const receipt=privateRow.extend({portalUserId:id,kind:z.literal("employer"),ref:z.string().regex(receiptPattern),submissionKey:z.string().regex(/^[a-f0-9]{64}$/),employerLeadId:id,status:z.literal("received")});
export const validPortal=(actor:PortalIdentity,kind:PortalIdentity["profile"]["kind"])=>actor.profile.kind===kind&&actor.profile.authUserId===actor.userId&&actor.profile.$id===actor.userId&&id.safeParse(actor.userId).success;
export const txParams=(transactionId?:string)=>transactionId?{transactionId}:{};
export async function readPrivate(db:DB,tableId:string,rowId:string,transactionId?:string){
  try{return await db.tables.getRow({databaseId:db.databaseId,tableId,rowId,...txParams(transactionId)});}
  catch(error){if(providerCode(error)===404)return null;throw error;}
}
/** Only a canonical account-bound employer receipt, never an email/domain match.
 * Manager review can resolve a candidate member; portal callers MUST bind UID. */
export async function employerReceipt(db:DB,teamId:string,reference:string,uid:string|undefined,transactionId?:string){
  if(!receiptPattern.test(reference))return null;
  const result=await db.tables.listRows({databaseId:db.databaseId,tableId:"intake_submissions",queries:[Query.equal("teamId",teamId),Query.equal("ref",reference),...(uid?[Query.equal("portalUserId",uid)]:[]),Query.limit(2)],total:true,ttl:0,...txParams(transactionId)});
  if(result.total!==1||result.rows.length!==1)return null;
  const r=receipt.safeParse(result.rows[0]);
  if(!r.success||r.data.teamId!==teamId||r.data.ref!==reference||(uid&&r.data.portalUserId!==uid)||r.data.$id!==stableRowId("receipt:"+r.data.submissionKey)||r.data.employerLeadId!==stableRowId("subject:"+r.data.submissionKey))return null;
  const parsed=employer.safeParse(await readPrivate(db,"employer_leads",r.data.employerLeadId,transactionId));
  if(!parsed.success||parsed.data.$id!==r.data.employerLeadId||parsed.data.teamId!==teamId||parsed.data.portalUserId!==r.data.portalUserId)return null;
  return {receipt:r.data,lead:parsed.data};
}
export async function ownCandidate(db:DB,actor:PortalIdentity,teamId:string,transactionId?:string){
  if(!validPortal(actor,"candidate"))return null;
  const candidateId=portalProfessionalId(teamId,actor.userId),r=owned.safeParse(await readPrivate(db,"professionals",candidateId,transactionId));
  return r.success&&r.data.$id===candidateId&&r.data.teamId===teamId&&r.data.portalUserId===actor.userId?r.data:null;
}

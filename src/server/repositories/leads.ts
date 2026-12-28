import "server-only";
import { Query } from "node-appwrite";
import { z } from "zod";
import { appwriteId } from "@/domains/identity/staff";
import { currentStaff } from "@/server/auth/session";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { canReadLead,leadListScope } from "@/server/authorization/lead-scope";
import { providerCode } from "@/server/auth/resolve";
import { activeConsentSubjects } from "@/server/governance/consent-store";
import { audit } from "@/server/security/audit";

const summarySchema=z.object({
  $id:appwriteId,teamId:appwriteId,ownerId:appwriteId.nullish(),
  companyName:z.string().min(1).max(120),roleTitle:z.string().min(1).max(120),
  city:z.string().min(1).max(120),status:z.enum(["new","contacted","qualified","converted","closed","spam"]),
  $createdAt:z.iso.datetime({offset:true}),
});
const detailSchema=summarySchema.extend({contactName:z.string().min(1).max(120),email:z.email().max(254),phone:z.string().max(24),openings:z.number().int().min(1).max(100),urgency:z.string().max(32)});
const summaryFields=["$id","teamId","ownerId","companyName","roleTitle","city","status","$createdAt"];
const resultDTO=(row:z.infer<typeof summarySchema>)=>({id:row.$id,companyName:row.companyName,roleTitle:row.roleTitle,city:row.city,status:row.status,createdAt:row.$createdAt});

export async function listLeads(page=1) {
  const session=await currentStaff();
  if (session.status!=="authenticated") return {kind:"denied" as const};
  const actor=session.actor;
  const scope=leadListScope(actor);
  if (!scope) return {kind:"denied" as const};
  const safePage=Number.isSafeInteger(page)&&page>=1&&page<=40?page:1;
  const {tables,databaseId}=createRuntimeClient();
  const queries=[Query.equal("teamId",scope.teamId),Query.limit(25),Query.offset((safePage-1)*25),Query.orderDesc("$createdAt"),Query.select(summaryFields)];
  if (scope.ownerId) queries.push(Query.equal("ownerId",scope.ownerId));
  const result=await tables.listRows({databaseId,tableId:"employer_leads",queries,total:false,ttl:0});
  // Re-check every record: filters alone are not an authorization boundary.
  const scoped=result.rows.map(row=>summarySchema.parse(row)).filter(row=>canReadLead(actor,row));
  const active=await activeConsentSubjects(actor.teamId,"employer_lead","hiring_request_processing",scoped.map(row=>row.$id));
  const rows=scoped.filter(row=>active.has(row.$id)).map(resultDTO);
  await audit({actorId:actor.userId,action:"lead.read",resourceType:"employer_lead",outcome:"allowed"});
  return {kind:"allowed" as const,rows,page:safePage,hasNext:result.rows.length===25 && safePage<40};
}
export async function getLead(id:string) {
  const parsed=appwriteId.safeParse(id);
  if (!parsed.success) return null;
  const session=await currentStaff();
  if (session.status!=="authenticated" || !leadListScope(session.actor)) return null;
  const actor=session.actor;
  const {tables,databaseId}=createRuntimeClient();
  let raw;
  try {raw=await tables.getRow({databaseId,tableId:"employer_leads",rowId:parsed.data,queries:[Query.select([...summaryFields,"contactName","email","phone","openings","urgency"])]});}
  catch(error){if(providerCode(error)===404)return null;throw error;}
  const row=detailSchema.safeParse(raw);
  if (!row.success || row.data.$id!==parsed.data || !canReadLead(actor,row.data)) return null;
  if(!(await activeConsentSubjects(actor.teamId,"employer_lead","hiring_request_processing",[row.data.$id])).has(row.data.$id))return null;
  await audit({actorId:actor.userId,action:"lead.read",resourceType:"employer_lead",resourceId:row.data.$id,outcome:"allowed"});
  return {...resultDTO(row.data),contactName:row.data.contactName,email:row.data.email,phone:row.data.phone,openings:row.data.openings,urgency:row.data.urgency};
}

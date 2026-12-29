import "server-only";
import { Query } from "node-appwrite";
import { z } from "zod";
import { appwriteId } from "@/domains/identity/staff";
import { currentStaff } from "@/server/auth/session";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { leaderScopeForCandidate,canReviewCandidate } from "@/server/authorization/professional-scope";
import { activeConsentSubjects } from "@/server/governance/consent-store";
import { audit } from "@/server/security/audit";
import { providerCode } from "@/server/auth/resolve";

const summary=z.object({$id:appwriteId,teamId:appwriteId,ownerId:appwriteId.nullish(),fullName:z.string().min(1).max(120),city:z.string().max(120),disciplineId:z.string().max(64),experienceMonths:z.number().int().nonnegative(),availability:z.string().max(32),status:z.string().max(32)});
const detail=summary.extend({email:z.email(),normalizedEmail:z.string(),phone:z.string().nullish(),normalizedPhone:z.string().nullish(),portfolioUrl:z.url().refine(value=>{if(!URL.canParse(value))return false;const url=new URL(value);return url.protocol==="https:"&&!url.username&&!url.password;}).nullish()});
const fields=["$id","teamId","ownerId","fullName","city","disciplineId","experienceMonths","availability","status"];
const dto=(row:z.infer<typeof summary>)=>({id:row.$id,fullName:row.fullName,city:row.city,discipline:row.disciplineId,experienceMonths:row.experienceMonths,availability:row.availability,status:row.status});
export async function listProfessionals(page:number){
  const session=await currentStaff();
  if(session.status!=="authenticated")return null;
  const actor=session.actor,scope=leaderScopeForCandidate(actor);
  if(!scope)return null;
  const safePage=Number.isInteger(page)&&page>=1&&page<=40?page:1;
  const {tables,databaseId}=createRuntimeClient();
  const queries=[Query.equal("teamId",scope.teamId),Query.limit(25),Query.offset((safePage-1)*25),Query.orderDesc("$createdAt"),Query.select(fields)];
  if(scope.ownerId)queries.push(Query.equal("ownerId",scope.ownerId));
  const result=await tables.listRows({databaseId,tableId:"professionals",queries,total:false,ttl:0});
  const scoped=result.rows.map(row=>summary.parse(row)).filter(row=>canReviewCandidate(actor,row));
  const active=await activeConsentSubjects(actor.teamId,"professional","recruitment_processing",scoped.map(row=>row.$id));
  await audit({actorId:actor.userId,action:"professional.read",resourceType:"professional",outcome:"allowed"});
  return {rows:scoped.filter(row=>active.has(row.$id)).map(dto),page:safePage,hasNext:result.rows.length===25&&safePage<40};
}
export async function getProfessional(id:string){
  if(!appwriteId.safeParse(id).success)return null;
  const session=await currentStaff();
  if(session.status!=="authenticated"||!leaderScopeForCandidate(session.actor))return null;
  const actor=session.actor;
  const {tables,databaseId}=createRuntimeClient();
  let raw;
  try{raw=await tables.getRow({databaseId,tableId:"professionals",rowId:id,queries:[Query.select([...fields,"email","normalizedEmail","phone","normalizedPhone","portfolioUrl"])]});}catch(error){if(providerCode(error)===404)return null;throw error;}
  const parsed=detail.safeParse(raw);
  if(!parsed.success||parsed.data.$id!==id||!canReviewCandidate(actor,parsed.data))return null;
  const row=parsed.data;
  if(!(await activeConsentSubjects(actor.teamId,"professional","recruitment_processing",[id])).has(id))return null;
  let duplicateHint=false;
  if(actor.roles.includes("manager")){
    for(const [field,value] of [["normalizedEmail",row.normalizedEmail],["normalizedPhone",row.normalizedPhone]]){
      if(!value)continue;
      const matches=await tables.listRows({databaseId,tableId:"professionals",queries:[Query.equal("teamId",actor.teamId),Query.equal(field!,value),Query.limit(3),Query.select(["$id","teamId"])],total:false,ttl:0});
      if(matches.rows.some(candidate=>candidate.teamId===actor.teamId&&candidate.$id!==id)){duplicateHint=true;break;}
    }
  }
  await audit({actorId:actor.userId,action:"professional.read",resourceType:"professional",resourceId:id,outcome:"allowed"});
  return {...dto(row),email:row.email,phone:row.phone,portfolioUrl:row.portfolioUrl,duplicateHint};
}

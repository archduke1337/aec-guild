import "server-only";
import { Query } from "node-appwrite";
import { cookies } from "next/headers";
import { z } from "zod";
import type { StaffIdentity } from "@/domains/identity/staff";
import { staffProfileSchema,appwriteId } from "@/domains/identity/staff";
import { getRecruitmentConfig,getIntroductionWithdrawalConfig } from "@/config/recruitment-env";
import { currentStaff } from "@/server/auth/session";
import { staffCookie } from "@/server/auth/cookie";
import { createRuntimeClient,createSessionClient } from "@/server/appwrite/clients";
import { authorize } from "@/server/authorization/policy";
export const isManager=(actor:StaffIdentity)=>authorize(actor,"recruitment.manage",{confirmedTeamAccess:true});
export function inScope(actor:StaffIdentity,row:{teamId:string;ownerId?:string|null}){
  return row.teamId===actor.teamId&&authorize(actor,"recruitment.read",{confirmedTeamAccess:true,assignedTo:row.ownerId??undefined});
}
export async function recruitmentActor(){
  const config=getRecruitmentConfig(process.env);
  if(!config)return null;
  const session=await currentStaff();
  if(session.status!=="authenticated"||!session.actor.roles.some(role=>role==="manager"||role==="recruiter"))return null;
  return {actor:session.actor,config};
}
const member=z.object({userId:appwriteId,teamId:appwriteId,confirm:z.boolean(),roles:z.array(z.string())});
/** Real membership from the current manager's session, not a profile role or client claim. */
export async function eligibleMemberIds(actor:StaffIdentity,config:{APP_BASE_URL:string},roles:ReadonlyArray<string>=["recruiter","manager"]){
  if(!isManager(actor))return [];
  const secret=(await cookies()).get(staffCookie(config.APP_BASE_URL).name)?.value;
  if(!secret)throw Error("Session unavailable");
  const result=await createSessionClient(secret).teams.listMemberships({teamId:actor.teamId,queries:[Query.limit(100)],total:true});
  if(result.total!==result.memberships.length)throw Error("Membership listing requires pagination");
  const members=result.memberships.map(m=>member.parse(m));
  return members.filter(m=>m.teamId===actor.teamId&&m.confirm&&m.roles.some(r=>roles.includes(r))&&members.filter(other=>other.userId===m.userId).length===1).map(m=>m.userId);
}
export async function assignableStaff(){
  const ctx=await recruitmentActor();
  if(!ctx||!isManager(ctx.actor))return [];
  const ids=await eligibleMemberIds(ctx.actor,ctx.config);
  if(!ids.length)return [];
  const {tables,databaseId}=createRuntimeClient();
  const found=await tables.listRows({databaseId,tableId:"staff_profiles",queries:[Query.equal("teamId",ctx.actor.teamId),Query.equal("active",true),Query.equal("authUserId",ids),Query.limit(100)],total:true,ttl:0});
  if(found.total!==found.rows.length)return [];
  return found.rows.map(row=>staffProfileSchema.parse(row)).filter(row=>row.teamId===ctx.actor.teamId&&row.active&&row.authUserId===row.$id&&ids.includes(row.$id)).map(row=>({id:row.$id,name:row.displayName}));
}


export async function introductionWithdrawalActor(){
  const config=getIntroductionWithdrawalConfig(process.env);
  if(!config)return null;
  const session=await currentStaff();
  if(session.status!=="authenticated"||!isManager(session.actor))return null;
  return {actor:session.actor,config};
}

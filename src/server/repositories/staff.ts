import "server-only";
import { Query } from "node-appwrite";
import { staffProfileSchema } from "@/domains/identity/staff";
import { currentStaff } from "@/server/auth/session";
import { authorize } from "@/server/authorization/policy";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { audit } from "@/server/security/audit";

export async function listStaffProfiles() {
  const session=await currentStaff();
  if (session.status!=="authenticated" || !authorize(session.actor,"staff.manage")) return null;
  const actor=session.actor;
  const {tables,databaseId}=createRuntimeClient();
  const result=await tables.listRows({databaseId,tableId:"staff_profiles",queries:[Query.equal("teamId",actor.teamId),Query.limit(50),Query.select(["$id","authUserId","teamId","displayName","active","timezone"])],total:false,ttl:0});
  const profiles=result.rows.map(row=>staffProfileSchema.parse(row)).filter(row=>row.teamId===actor.teamId && row.$id===row.authUserId).map(row=>({id:row.$id,name:row.displayName,active:row.active,timezone:row.timezone}));
  await audit({actorId:actor.userId,action:"staff.directory.read",resourceType:"staff",outcome:"allowed"});
  return {profiles,truncated:result.rows.length===50};
}

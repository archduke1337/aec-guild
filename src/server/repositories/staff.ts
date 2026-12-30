import "server-only";
import { Query } from "node-appwrite";
import { staffProfileSchema,appwriteId } from "@/domains/identity/staff";
import { currentStaff } from "@/server/auth/session";
import { authorize,staffRoles } from "@/server/authorization/policy";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { manageableStaff,membershipSchema } from "@/server/auth/staff-status";
import { providerCode } from "@/server/auth/resolve";
import { audit } from "@/server/security/audit";

export async function listStaffProfiles(cursor?:string) {
  const session=await currentStaff();
  if (session.status!=="authenticated" || !authorize(session.actor,"staff.manage")) return null;
  const actor=session.actor;
  const {tables,teams,databaseId}=createRuntimeClient();
  if(cursor!==undefined){
    if(!appwriteId.safeParse(cursor).success)return null;
    try{
      const row=staffProfileSchema.safeParse(await tables.getRow({databaseId,tableId:"staff_profiles",rowId:cursor}));
      if(!row.success||row.data.teamId!==actor.teamId||row.data.$id!==cursor||row.data.authUserId!==cursor)return null;
    }catch(error){if(providerCode(error)===404)return null;throw error;}
  }
  const result=await tables.listRows({databaseId,tableId:"staff_profiles",queries:[Query.equal("teamId",actor.teamId),Query.orderAsc("$id"),Query.limit(26),...(cursor?[Query.cursorAfter(cursor)]:[]),Query.select(["$id","authUserId","teamId","displayName","active","timezone","operatorEnrolled"])],total:false,ttl:0});
  const scoped=result.rows.slice(0,25).map(row=>staffProfileSchema.parse(row)).filter(row=>row.teamId===actor.teamId&&row.$id===row.authUserId);
  let members:unknown[]=[];
  if(scoped.length)try{
    const found=await teams.listMemberships({teamId:actor.teamId,queries:[Query.equal("userId",scoped.map(p=>p.$id)),Query.limit(100)],total:true});
    if(found.total===found.memberships.length)members=found.memberships;
  }catch{/* Membership visibility is unavailable; never infer roles from a profile. */}
  const verified=members.flatMap(raw=>{const m=membershipSchema.safeParse(raw);return m.success&&m.data.teamId===actor.teamId&&m.data.confirm?[m.data]:[];});
  const profiles=scoped.map(p=>{
    const match=verified.filter(m=>m.userId===p.$id),member=match.length===1?match[0]:null;
    const roles=member?staffRoles.filter(role=>member.roles.includes(role)):null;
    return {id:p.$id,name:p.displayName,active:p.active,timezone:p.timezone,roles,manageable:!!member&&manageableStaff(actor,p.$id,member),enrolled:p.operatorEnrolled===true,pending:p.operatorEnrolled===false};
  });
  await audit({actorId:actor.userId,action:"staff.directory.read",resourceType:"staff",outcome:"allowed"});
  return {profiles,nextCursor:result.rows.length>25&&scoped.length===25?scoped.at(-1)!.$id:null};
}

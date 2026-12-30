import "server-only";
import { randomUUID } from "node:crypto";
import { Query } from "node-appwrite";
import { z } from "zod";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { appwriteId,staffProfileSchema,type StaffIdentity } from "@/domains/identity/staff";
import { authorize,staffRoles } from "@/server/authorization/policy";
export const statusInput=z.strictObject({userId:appwriteId,action:z.enum(["suspend","reactivate"])});
type DB=ReturnType<typeof createRuntimeClient>;
export const membershipSchema=z.object({$id:appwriteId,userId:appwriteId,teamId:appwriteId,confirm:z.boolean(),roles:z.array(z.string())});
/** Owners and self-management are always excluded. Roles come from provider,
 * never user-editable profile fields. Pending invites cannot be activated here.
 */
export function manageableStaff(actor:StaffIdentity,targetId:string,membership:unknown){
  const member=membershipSchema.safeParse(membership);
  return authorize(actor,"staff.manage")&&actor.userId!==targetId&&member.success&&member.data.confirm&&member.data.teamId===actor.teamId&&member.data.userId===targetId&&
    !member.data.roles.includes("owner")&&member.data.roles.some(role=>staffRoles.some(r=>r===role));
}
export async function canManageStaffTarget(db:DB,actor:StaffIdentity,userId:string){
  if(!authorize(actor,"staff.manage")||actor.userId===userId)return false;
  const found=await db.teams.listMemberships({teamId:actor.teamId,queries:[Query.equal("userId",userId),Query.limit(2)],total:true});
  return found.total===1&&found.memberships.length===1&&manageableStaff(actor,userId,found.memberships[0]);
}
export async function setStaffStatus(db:DB,actor:StaffIdentity,input:z.infer<typeof statusInput>){
  if(!authorize(actor,"staff.manage")||actor.userId===input.userId)return "denied" as const;
  const {tables,users,teams,databaseId}=db,userId=input.userId;
  try{
    const members=await teams.listMemberships({teamId:actor.teamId,queries:[Query.equal("userId",userId),Query.limit(2)],total:true});
    if(members.total!==1||members.memberships.length!==1||!manageableStaff(actor,userId,members.memberships[0]))return "denied" as const;
    const tx=(await tables.createTransaction({ttl:120})).$id;if(!tx)throw Error("Missing transaction");
    const active=input.action==="reactivate";let attempted=false;
    try{
      const row=await tables.getRow({databaseId,tableId:"staff_profiles",rowId:userId,transactionId:tx});
      const p=staffProfileSchema.safeParse(row);
      if(!p.success||p.data.$id!==userId||p.data.authUserId!==userId||p.data.teamId!==actor.teamId||row.$permissions.length||p.data.active===active){
        await tables.updateTransaction({transactionId:tx,rollback:true});return "denied" as const;
      }
      // Don't use status management to bypass invitation or account enrollment.
      if(active){
        const user=await users.get({userId});
        if(user.$id!==userId||!user.status||(p.data.operatorEnrolled===false||(!user.emailVerification&&p.data.operatorEnrolled!==true))){
          await tables.updateTransaction({transactionId:tx,rollback:true});return "denied" as const;
        }
      }
      await tables.updateRow({databaseId,tableId:"staff_profiles",rowId:userId,transactionId:tx,data:{active},permissions:[]});
      await tables.createRow({databaseId,tableId:"audit_logs",rowId:randomUUID(),transactionId:tx,permissions:[],data:{actorType:"staff",actorId:actor.userId,action:"staff."+input.action,resourceType:"staff",resourceId:userId,outcome:"allowed",correlationId:randomUUID(),occurredAt:new Date().toISOString()}});
      attempted=true;
      const commit=await tables.updateTransaction({transactionId:tx,commit:true});if(commit.status!=="committed")return "unconfirmed" as const;
    }catch{
      if(!attempted)try{await tables.updateTransaction({transactionId:tx,rollback:true});}catch{/* TTL */}
      return "unconfirmed" as const;
    }
    // A fresh request resolves staff profile and denies suspended staff even
    // when provider revocation fails. Report the distinction explicitly.
    if(!active)try{await users.deleteSessions({userId});}catch{return "suspended-local" as const;}
    return "saved" as const;
  }catch{return "unconfirmed" as const;}
}

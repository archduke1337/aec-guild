import "server-only";
import { randomBytes,createHash,randomUUID } from "node:crypto";
import { Query } from "node-appwrite";
import { z } from "zod";
import { appwriteId as id,staffProfileSchema,type StaffIdentity } from "@/domains/identity/staff";
import { authorize } from "@/server/authorization/policy";
import type { createRuntimeClient } from "@/server/appwrite/clients";
import { inviteRoles } from "./invites";
import { membershipSchema,manageableStaff,canManageStaffTarget } from "./staff-status";
import { withStaffLifecycleLock } from "./staff-lifecycle-lock";
import { providerCode } from "./resolve";
type DB=ReturnType<typeof createRuntimeClient>;
export const staffLifecycleInput=z.discriminatedUnion("action",[z.strictObject({action:z.literal("reissue"),userId:id}),z.strictObject({action:z.literal("role"),userId:id,role:z.enum(inviteRoles),attested:z.literal("yes")})]);
type Input=z.infer<typeof staffLifecycleInput>;
type Result={kind:"saved"}|{kind:"reissued";code:string;expiresAt:string}|{kind:"denied"|"busy"|"unconfirmed"};
export async function changeStaffLifecycle(db:DB,actor:StaffIdentity,input:Input):Promise<Result>{
  if(!staffLifecycleInput.safeParse(input).success||!authorize(actor,"staff.manage")||actor.userId===input.userId)return {kind:"denied"};
  const {tables,users,teams,databaseId}=db,userId=input.userId,teamId=actor.teamId;
  try{if(!await canManageStaffTarget(db,actor,userId))return {kind:"denied"};}catch{return {kind:"unconfirmed"};}
  const locked=await withStaffLifecycleLock<Result>(db,teamId,userId,input.action,async()=>{
    const found=await teams.listMemberships({teamId,queries:[Query.equal("userId",userId),Query.limit(2)],total:true});
    if(found.total!==1||found.memberships.length!==1||!manageableStaff(actor,userId,found.memberships[0]))return {kind:"denied"};
    const membership=membershipSchema.parse(found.memberships[0]);
    const raw=await tables.getRow({databaseId,tableId:"staff_profiles",rowId:userId}),profile=staffProfileSchema.safeParse(raw);
    if(!profile.success||profile.data.$id!==userId||profile.data.authUserId!==userId||profile.data.teamId!==teamId||profile.data.active||!Array.isArray(raw.$permissions)||raw.$permissions.length)return {kind:"denied"};
    const user=await users.get({userId});if(user.$id!==userId||!user.status)return {kind:"denied"};
    const stamp=new Date().toISOString();
    const audit=(action:string)=>({actorType:"staff",actorId:actor.userId,action,resourceType:"staff",resourceId:userId,outcome:"allowed",correlationId:randomUUID(),occurredAt:stamp});
    if(input.action==="reissue"){
      // An existing pending operator invite only; do not reset a suspended or
      // email-verified account, promote an owner, or adopt an orphan by email.
      if(profile.data.operatorEnrolled!==false||user.emailVerification)return {kind:"denied"};
      try{await tables.getRow({databaseId,tableId:"portal_profiles",rowId:userId});return {kind:"denied"};}catch(e){if(providerCode(e)!==404)throw e;}
      const code=userId+"."+randomBytes(32).toString("base64url"),expiresAt=new Date(Date.now()+24*3600000).toISOString(),codeHash=createHash("sha256").update(code).digest("hex");
      const tx=(await tables.createTransaction({ttl:120})).$id;if(!tx)return {kind:"unconfirmed"};let attempted=false;
      try{
        let existing=false;
        try{const row=await tables.getRow({databaseId,tableId:"staff_invites",rowId:userId,transactionId:tx});if(row.$id!==userId||!Array.isArray(row.$permissions)||row.$permissions.length)throw Error("Unsafe invite");existing=true;}catch(e){if(providerCode(e)!==404)throw e;}
        const args={databaseId,tableId:"staff_invites",rowId:userId,transactionId:tx,permissions:[],data:{codeHash,expiresAt}};
        if(existing)await tables.updateRow(args);else await tables.createRow(args);
        await tables.createRow({databaseId,tableId:"audit_logs",rowId:randomUUID(),permissions:[],transactionId:tx,data:audit("staff.invite.reissue")});
        attempted=true;await tables.updateTransaction({transactionId:tx,commit:true});
      }catch{if(!attempted)try{await tables.updateTransaction({transactionId:tx,rollback:true});}catch{/* TTL */}}
      const confirmed=await tables.getRow({databaseId,tableId:"staff_invites",rowId:userId});
      return confirmed.$id===userId&&confirmed.$permissions.length===0&&confirmed.codeHash===codeHash&&Date.parse(confirmed.expiresAt)===Date.parse(expiresAt)?{kind:"reissued",code,expiresAt}:{kind:"unconfirmed"};
    }
    // A role replacement is permitted only for enrolled, suspended staff.
    // Keep suspension in place while the external provider update is made.
    if(profile.data.operatorEnrolled!==true||membership.roles.length!==1||membership.roles[0]===input.role)return {kind:"denied"};
    await users.deleteSessions({userId});
    const updated=membershipSchema.safeParse(await teams.updateMembership({teamId,membershipId:membership.$id,roles:[input.role]}));
    if(!updated.success||updated.data.$id!==membership.$id||!manageableStaff(actor,userId,updated.data)||updated.data.roles.length!==1||updated.data.roles[0]!==input.role)return {kind:"unconfirmed"};
    const after=await teams.listMemberships({teamId,queries:[Query.equal("userId",userId),Query.limit(2)],total:true});
    const actual=membershipSchema.safeParse(after.memberships[0]);
    if(after.total!==1||after.memberships.length!==1||!actual.success||actual.data.$id!==membership.$id||!manageableStaff(actor,userId,actual.data)||actual.data.roles.length!==1||actual.data.roles[0]!==input.role)return {kind:"unconfirmed"};
    await tables.createRow({databaseId,tableId:"audit_logs",rowId:randomUUID(),permissions:[],data:audit("staff.role."+membership.roles[0]+".to."+input.role)});
    return {kind:"saved"};
  },r=>r.kind!=="unconfirmed");
  return locked.kind==="ok"?locked.value:{kind:locked.kind};
}

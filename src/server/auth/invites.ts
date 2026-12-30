import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { ID, Query } from "node-appwrite";
import { z } from "zod";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { staffProfileSchema, appwriteId,type StaffIdentity } from "@/domains/identity/staff";
import { providerCode } from "./resolve";
import { getStaffLifecycleConfig } from "@/config/account-governance-env";
import { issueReservedStaffInvite } from "./staff-provisioning";
import { withStaffLifecycleLock } from "./staff-lifecycle-lock";
import { getAuthConfig } from "@/config/appwrite-env";

export const inviteRoles = ["manager","recruiter","verifier","publisher","finance"] as const;
export const inviteInput = z.strictObject({email:z.email().trim().max(254), name:z.string().trim().min(1).max(120),role:z.enum(inviteRoles)});
const activationInput=z.strictObject({code:z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,35}\.[A-Za-z0-9_-]{43}$/),password:z.string().min(12).max(256),confirm:z.string().max(256)}).refine(v=>v.password===v.confirm);
export const activationSchema=activationInput;
const hash=(code:string)=>createHash("sha256").update(code,"utf8").digest("hex");
export function matchesInvite(code:string,storedHash:string,expiresAt:string,now=Date.now()){
  return /^[a-f0-9]{64}$/.test(storedHash)&&Number.isFinite(Date.parse(expiresAt))&&Date.parse(expiresAt)>now&&timingSafeEqual(Buffer.from(hash(code),"hex"),Buffer.from(storedHash,"hex"));
}

export async function issueStaffInvite(data:z.infer<typeof inviteInput>,teamId:string,actor?:StaffIdentity){
  if(getStaffLifecycleConfig(process.env)){
    if(!actor||actor.teamId!==teamId)throw Error("Denied");
    return issueReservedStaffInvite(createRuntimeClient(),actor,data);
  }
  const {users,teams,tables,databaseId}=createRuntimeClient();
  const existing=await users.list({queries:[Query.equal("email",data.email),Query.limit(1)]});
  if(existing.total!==0)throw Error("Existing account");
  const user=await users.create({userId:ID.unique(),email:data.email,password:randomBytes(48).toString("base64url"),name:data.name});
  const membership=await teams.createMembership({teamId,userId:user.$id,roles:[data.role]});
  if(!membership.confirm||membership.userId!==user.$id||membership.teamId!==teamId)throw Error("Membership not confirmed");
  await tables.createRow({databaseId,tableId:"staff_profiles",rowId:user.$id,data:{authUserId:user.$id,teamId,displayName:data.name,active:false,timezone:"Asia/Kolkata",operatorEnrolled:false},permissions:[]});
  const code=user.$id+"."+randomBytes(32).toString("base64url"),expiresAt=new Date(Date.now()+24*3600000).toISOString();
  await tables.createRow({databaseId,tableId:"staff_invites",rowId:user.$id,data:{codeHash:hash(code),expiresAt},permissions:[]});
  return {code,expiresAt};
}

async function activateStaffCore(code:string,password:string){
  const config=getAuthConfig(process.env);
  if(!config||!process.env.APPWRITE_API_KEY||!activationInput.safeParse({code,password,confirm:password}).success)return false;
  const userId=code.slice(0,code.lastIndexOf("."));
  if(!appwriteId.safeParse(userId).success)return false;
  const {users,teams,tables,databaseId}=createRuntimeClient(),teamId=config.APPWRITE_STAFF_TEAM_ID;
  try{
    const invite=await tables.getRow({databaseId,tableId:"staff_invites",rowId:userId});
    if(invite.$id!==userId||invite.$permissions.length||!matchesInvite(code,invite.codeHash,invite.expiresAt))return false;
    const user=await users.get({userId});
    const membership=await teams.listMemberships({teamId,queries:[Query.equal("userId",userId),Query.limit(2)]});
    const rawProfile=await tables.getRow({databaseId,tableId:"staff_profiles",rowId:userId}),profile=staffProfileSchema.safeParse(rawProfile);
    if(!user.status||user.$id!==userId||!profile.success||profile.data.authUserId!==userId||profile.data.$id!==userId||profile.data.teamId!==teamId||profile.data.active||!Array.isArray(rawProfile.$permissions)||rawProfile.$permissions.length||profile.data.operatorEnrolled===true||membership.total!==1||membership.memberships.length!==1||!membership.memberships[0].confirm||membership.memberships[0].userId!==userId||membership.memberships[0].teamId!==teamId||!membership.memberships[0].roles.some(r=>r==="owner"||(inviteRoles as readonly string[]).includes(r)))return false;
    // Unique claim ensures only one concurrent redeemer can continue, even if
    // the provider treats repeated DELETE as idempotent. The claim contains
    // no code and expires through the existing rate-bucket pruning operation.
    await tables.createRow({databaseId,tableId:"rate_limit_buckets",rowId:hash("staff-activation:"+code).slice(0,36),permissions:[],data:{windowEnd:invite.expiresAt,hits:1}});
    // Fail closed on subsequent provider error; operator must replace invite.
    await tables.deleteRow({databaseId,tableId:"staff_invites",rowId:userId});
    await users.updatePassword({userId,password});
    await users.deleteSessions({userId});
    await tables.updateRow({databaseId,tableId:"staff_profiles",rowId:userId,data:{active:true,operatorEnrolled:true},permissions:[]});
    return true;
  }catch(error){if([401,403,404,409].includes(providerCode(error)??0))return false;throw error;}
}

/** Preserve the account-only pilot before v9; after its attestation is set,
 * activation and replacement share one target UID lock. */
export async function activateStaff(code:string,password:string){
  const cfg=getStaffLifecycleConfig(process.env);
  if(!cfg)return activateStaffCore(code,password);
  if(!activationInput.safeParse({code,password,confirm:password}).success)return false;
  const userId=code.slice(0,code.lastIndexOf("."));
  const db=createRuntimeClient();
  // Prove possession before obtaining a durable lock; core repeats this check under the lock.
  try{const prior=await db.tables.getRow({databaseId:db.databaseId,tableId:"staff_invites",rowId:userId});if(prior.$id!==userId||!Array.isArray(prior.$permissions)||prior.$permissions.length||!matchesInvite(code,prior.codeHash,prior.expiresAt))return false;}catch(e){if(providerCode(e)===404)return false;throw e;}
  const result=await withStaffLifecycleLock(db,cfg.APPWRITE_STAFF_TEAM_ID,userId,"activate",()=>activateStaffCore(code,password));
  return result.kind==="ok"&&result.value;
}

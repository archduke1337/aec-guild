import "server-only";
import { createHash,randomBytes,randomUUID } from "node:crypto";
import { Query } from "node-appwrite";
import { z } from "zod";
import type { StaffIdentity } from "@/domains/identity/staff";
import { staffProfileSchema } from "@/domains/identity/staff";
import { authorize } from "@/server/authorization/policy";
import type { createRuntimeClient } from "@/server/appwrite/clients";
import { withStaffLifecycleLock } from "./staff-lifecycle-lock";
import { membershipSchema } from "./staff-status";
type DB=ReturnType<typeof createRuntimeClient>;
const input=z.strictObject({email:z.email().trim().max(254),name:z.string().trim().min(1).max(120),role:z.enum(["manager","recruiter","verifier","publisher","finance"])});
/** Initial invite reservation before external Auth writes. No unrelated existing
 * account is ever adopted. Uncertain outcome retains UID and lock for a human. */
export async function issueReservedStaffInvite(db:DB,actor:StaffIdentity,data:z.infer<typeof input>){
  if(!authorize(actor,"staff.manage")||!input.safeParse(data).success)throw Error("Denied");
  const {tables,users,teams,databaseId}=db,teamId=actor.teamId,userId=randomUUID();
  const existing=await users.list({queries:[Query.equal("email",data.email),Query.limit(1)]});
  if(existing.total!==0||existing.users.length)throw Error("Existing account");
  const audit=(action:string)=>({actorType:"staff",actorId:actor.userId,action,resourceType:"staff",resourceId:userId,outcome:"allowed",correlationId:randomUUID(),occurredAt:new Date().toISOString()});
  const result=await withStaffLifecycleLock(db,teamId,userId,"provision",async()=>{
    const row=await tables.createRow({databaseId,tableId:"staff_profiles",rowId:userId,data:{authUserId:userId,teamId,displayName:data.name,active:false,timezone:"Asia/Kolkata",operatorEnrolled:false},permissions:[]});
    const p=staffProfileSchema.safeParse(row);
    if(!p.success||p.data.$id!==userId||p.data.authUserId!==userId||p.data.teamId!==teamId||p.data.active||p.data.operatorEnrolled!==false||!Array.isArray(row.$permissions)||row.$permissions.length)throw Error("Reservation unconfirmed");
    await tables.createRow({databaseId,tableId:"audit_logs",rowId:randomUUID(),data:audit("staff.invite.reserve"),permissions:[]});
    const user=await users.create({userId,email:data.email,password:randomBytes(48).toString("base64url"),name:data.name});
    if(user.$id!==userId||!user.status||user.email.trim().toLowerCase()!==data.email.trim().toLowerCase())throw Error("User not confirmed");
    const membership=membershipSchema.safeParse(await teams.createMembership({teamId,userId,roles:[data.role]}));
    if(!membership.success||!membership.data.confirm||membership.data.userId!==userId||membership.data.teamId!==teamId||membership.data.roles.length!==1||membership.data.roles[0]!==data.role)throw Error("Membership not confirmed");
    const code=userId+"."+randomBytes(32).toString("base64url"),expiresAt=new Date(Date.now()+24*3600000).toISOString(),codeHash=createHash("sha256").update(code).digest("hex");
    const tx=(await tables.createTransaction({ttl:120})).$id;if(!tx)throw Error("Missing transaction");let attempted=false;
    try{
      await tables.createRow({databaseId,tableId:"staff_invites",rowId:userId,transactionId:tx,permissions:[],data:{codeHash,expiresAt}});
      await tables.createRow({databaseId,tableId:"audit_logs",rowId:randomUUID(),transactionId:tx,permissions:[],data:audit("staff.invite.issue")});
      attempted=true;await tables.updateTransaction({transactionId:tx,commit:true});
    }catch{if(!attempted)try{await tables.updateTransaction({transactionId:tx,rollback:true});}catch{/* TTL */}}
    const actual=await tables.getRow({databaseId,tableId:"staff_invites",rowId:userId});
    if(actual.$id!==userId||actual.$permissions.length||actual.codeHash!==codeHash||Date.parse(actual.expiresAt)!==Date.parse(expiresAt))throw Error("Invite not confirmed");
    return {code,expiresAt};
  });
  if(result.kind!=="ok")throw Error("Invite not confirmed");
  return result.value;
}

/** Owner-controlled password account, with no public staff signup or activation
 * token. Do not adopt an existing UID/email. A partial provider operation
 * leaves the reserved profile inactive and lock retained for reconciliation. */
export const directStaffInput=input.extend({password:z.string().min(12).max(256)});
export async function issueDirectStaffAccount(db:DB,actor:StaffIdentity,data:z.infer<typeof directStaffInput>){
  if(!authorize(actor,"staff.manage")||!directStaffInput.safeParse(data).success)return {kind:"denied"} as const;
  const {tables,users,teams,databaseId}=db,teamId=actor.teamId,userId=randomUUID();
  const existing=await users.list({queries:[Query.equal("email",data.email.trim().toLowerCase()),Query.limit(1)]});
  if(existing.total!==0||existing.users.length)return {kind:"conflict"} as const;
  const audit=(action:string)=>({actorType:"staff",actorId:actor.userId,action,resourceType:"staff",resourceId:userId,outcome:"allowed",correlationId:randomUUID(),occurredAt:new Date().toISOString()});
  const result=await withStaffLifecycleLock(db,teamId,userId,"provision",async()=>{
    const row=await tables.createRow({databaseId,tableId:"staff_profiles",rowId:userId,data:{authUserId:userId,teamId,displayName:data.name,active:false,timezone:"Asia/Kolkata",operatorEnrolled:false},permissions:[]});
    const p=staffProfileSchema.safeParse(row);
    if(!p.success||p.data.$id!==userId||p.data.authUserId!==userId||p.data.teamId!==teamId||p.data.active||p.data.operatorEnrolled!==false||!Array.isArray(row.$permissions)||row.$permissions.length)throw Error("Reservation unconfirmed");
    await tables.createRow({databaseId,tableId:"audit_logs",rowId:randomUUID(),data:audit("staff.account.reserve"),permissions:[]});
    const user=await users.create({userId,email:data.email.trim().toLowerCase(),password:data.password,name:data.name});
    if(user.$id!==userId||!user.status||user.email.trim().toLowerCase()!==data.email.trim().toLowerCase())throw Error("User not confirmed");
    const member=membershipSchema.safeParse(await teams.createMembership({teamId,userId,roles:[data.role]}));
    if(!member.success||!member.data.confirm||member.data.userId!==userId||member.data.teamId!==teamId||member.data.roles.length!==1||member.data.roles[0]!==data.role)throw Error("Membership not confirmed");
    const tx=(await tables.createTransaction({ttl:120})).$id;if(!tx)throw Error("Missing transaction");let attempted=false;
    const auditId=randomUUID();
    try{
      await tables.updateRow({databaseId,tableId:"staff_profiles",rowId:userId,transactionId:tx,data:{active:true,operatorEnrolled:true},permissions:[]});
      await tables.createRow({databaseId,tableId:"audit_logs",rowId:auditId,transactionId:tx,permissions:[],data:audit("staff.account.create")});
      attempted=true;await tables.updateTransaction({transactionId:tx,commit:true});
    }catch{if(!attempted)try{await tables.updateTransaction({transactionId:tx,rollback:true});}catch{/* TTL */}}
    const actual=await tables.getRow({databaseId,tableId:"staff_profiles",rowId:userId}),confirmed=staffProfileSchema.safeParse(actual);
    const event=await tables.getRow({databaseId,tableId:"audit_logs",rowId:auditId});
    if(!confirmed.success||confirmed.data.$id!==userId||confirmed.data.authUserId!==userId||confirmed.data.teamId!==teamId||!confirmed.data.active||confirmed.data.operatorEnrolled!==true||actual.$permissions.length||event.resourceId!==userId||event.actorId!==actor.userId||event.action!=="staff.account.create")throw Error("Provisioning unconfirmed");
    return {userId};
  });
  return result.kind==="ok"?{kind:"saved",userId:result.value.userId} as const:{kind:"unconfirmed"} as const;
}

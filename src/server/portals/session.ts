import "server-only";
import { randomUUID } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { z } from "zod";
import { createRuntimeClient,createSessionClient } from "@/server/appwrite/clients";
import { appwriteId } from "@/domains/identity/staff";
import { getAuthConfig } from "@/config/appwrite-env";
import { authCookie,providerSessionExpiry } from "@/server/auth/cookie";
import { providerCode } from "@/server/auth/resolve";
export const portalKind=z.enum(["candidate","employer"]);
export type PortalKind=z.infer<typeof portalKind>;
export const profileInput=z.strictObject({displayName:z.string().trim().min(1).max(120),headline:z.string().trim().max(120),city:z.string().trim().max(120)});
export const portalProfile=z.object({$id:appwriteId,authUserId:appwriteId,kind:portalKind,displayName:z.string().min(1).max(120),headline:z.string().nullable().optional(),city:z.string().nullable().optional()});
export type PortalIdentity={userId:string,email:string,emailVerified:boolean,profile:z.infer<typeof portalProfile>};
async function readActor(secret:string){
  const {account}=createSessionClient(secret);
  const user=await account.get(),session=await account.getSession({sessionId:"current"});
  if(!user.status||!appwriteId.safeParse(user.$id).success||session.userId!==user.$id||!providerSessionExpiry(session)||!user.email)return null;
  // Do not use email or user-editable prefs to resolve ownership.
  return {userId:user.$id,email:user.email,emailVerified:user.emailVerification,name:user.name,expires:providerSessionExpiry(session)!};
}
/** Reserve immutable account kind before provider account creation. A successful
 * Auth creation can recover from a failed login without choosing a new role.
 * Explicit provider rejection can remove the unused reservation; ambiguous
 * outcomes retain it for authorized reconciliation, never claim by email.
 */
export async function reservePortalAccount(kind:PortalKind,name:string,createAccount:(userId:string)=>Promise<{$id:string}>){
  const rowId=randomUUID(),{tables,databaseId}=createRuntimeClient();
  const row=await tables.createRow({databaseId,tableId:"portal_profiles",rowId,permissions:[],data:{authUserId:rowId,kind,displayName:name}});
  const parsed=portalProfile.safeParse(row);
  if(!parsed.success||parsed.data.$id!==rowId||parsed.data.authUserId!==rowId||parsed.data.kind!==kind||row.$permissions.length)throw Error("Account reservation not confirmed");
  try{
    const account=await createAccount(rowId);
    if(account.$id!==rowId)throw Error("Account creation not confirmed");
    return rowId;
  }catch(e){
    // Never delete on an ambiguous network or provider timeout.
    if([400,409].includes(providerCode(e)??0))try{await tables.deleteRow({databaseId,tableId:"portal_profiles",rowId});}catch{/* operator reconciliation */}
    throw e;
  }
}
export async function resolvePortal(secret:string,kind:PortalKind):Promise<PortalIdentity|null>{
  try{
    const actor=await readActor(secret);
    if(!actor)return null;
    const {tables,databaseId}=createRuntimeClient(),rowId=actor.userId;
    // Even inactive staff identities must not use a public portal.
    try{await tables.getRow({databaseId,tableId:"staff_profiles",rowId});return null;}
    catch(error){if(providerCode(error)!==404)throw error;}
    const row=await tables.getRow({databaseId,tableId:"portal_profiles",rowId});
    const parsed=portalProfile.safeParse(row);
    if(!parsed.success||parsed.data.$id!==rowId||parsed.data.authUserId!==rowId||parsed.data.kind!==kind||row.$permissions.length)return null;
    return {userId:rowId,email:actor.email,emailVerified:actor.emailVerified,profile:parsed.data};
  }catch(error){if([401,403,404].includes(providerCode(error)??0))return null;throw error;}
}
export const currentPortal=cache(async(kind:PortalKind)=>{
  const config=getAuthConfig(process.env);
  if(!config)return null;
  const secret=(await cookies()).get(authCookie(config.APP_BASE_URL,"portal").name)?.value;
  if(!secret)return null;
  return resolvePortal(secret,kind);
});
export async function updatePortal(secret:string,kind:PortalKind,data:z.infer<typeof profileInput>,allowWrite?:(userId:string)=>Promise<boolean>){
  const actor=await resolvePortal(secret,kind);
  if(!actor||(allowWrite&&!await allowWrite(actor.userId)))return false;
  const {tables,databaseId}=createRuntimeClient();
  await tables.updateRow({databaseId,tableId:"portal_profiles",rowId:actor.userId,data,permissions:[]});
  return true;
}

import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { appwriteId as id } from "@/domains/identity/staff";
import type { createRuntimeClient } from "@/server/appwrite/clients";
import { providerCode } from "./resolve";
type DB=ReturnType<typeof createRuntimeClient>;
const lockRow=z.object({$id:id,$permissions:z.array(z.string()).length(0),teamId:id,userId:id,nonce:id,operation:z.string(),acquiredAt:z.iso.datetime({offset:true})});
/** Unique provider row is the mutex for activation/reissue/role/status. A lost
 * response or uncertain external write leaves the lock for explicit operator
 * reconciliation. Do not expire/steal a lock while a provider write may run. */
export async function withStaffLifecycleLock<T>(db:DB,teamId:string,userId:string,operation:string,run:()=>Promise<T>,safeToUnlock:(value:T)=>boolean=()=>true):Promise<{kind:"ok";value:T}|{kind:"busy"|"unconfirmed"}>{
  if(!id.safeParse(userId).success||!id.safeParse(teamId).success)return {kind:"unconfirmed"};
  const {tables,databaseId}=db,tableId="staff_lifecycle_locks",nonce=randomUUID();
  try{
    const created=await tables.createRow({databaseId,tableId,rowId:userId,permissions:[],data:{teamId,userId,nonce,operation,acquiredAt:new Date().toISOString()}});
    const p=lockRow.safeParse(created);
    if(!p.success||p.data.$id!==userId||p.data.userId!==userId||p.data.teamId!==teamId||p.data.nonce!==nonce||p.data.operation!==operation)return {kind:"unconfirmed"};
  }catch(e){return {kind:providerCode(e)===409?"busy":"unconfirmed"};}
  try{
    const value=await run();
    if(!safeToUnlock(value))return {kind:"unconfirmed"};
    // Verify the same nonce before removing the lock; never remove another lock.
    const p=lockRow.safeParse(await tables.getRow({databaseId,tableId,rowId:userId}));
    if(!p.success||p.data.$id!==userId||p.data.teamId!==teamId||p.data.userId!==userId||p.data.nonce!==nonce)return {kind:"unconfirmed"};
    await tables.deleteRow({databaseId,tableId,rowId:userId});
    return {kind:"ok",value};
  }catch{return {kind:"unconfirmed"};}
}

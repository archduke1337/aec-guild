import "server-only";
import { Query } from "node-appwrite";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { normalizeEmail,normalizePhone } from "@/domains/intake/plan";
import { providerCode } from "@/server/auth/resolve";
import type { IntakeStore } from "./submit";

export function createIntakeStore(db:Pick<ReturnType<typeof createRuntimeClient>,"tables"|"databaseId">=createRuntimeClient()):IntakeStore{
  const {tables,databaseId}=db;
  return {
    readReceipt:async rowId=>{
      try{return await tables.getRow({databaseId,tableId:"intake_submissions",rowId});}
      catch(error){if(providerCode(error)===404)return null;throw error;}
    },
    hasProfessionalMatch:async(teamId,email,phone)=>{
      // Advisory only: even simultaneous submissions are independent review records.
      for(const [field,value] of [["normalizedEmail",normalizeEmail(email)],["normalizedPhone",normalizePhone(phone)]]) {
        const result=await tables.listRows({databaseId,tableId:"professionals",
          queries:[Query.equal("teamId",teamId),Query.equal(field,value),Query.limit(1),Query.select(["$id","teamId"])],total:false,ttl:0});
        if(result.rows.some(row=>row.teamId===teamId))return true;
      }
      return false;
    },
    begin:async()=>{const tx=await tables.createTransaction({ttl:120});if(!tx.$id)throw new Error("Missing transaction");return tx.$id;},
    stage:async(transactionId,row)=>{await tables.createRow({databaseId,tableId:row.tableId,rowId:row.rowId,data:row.data,permissions:[],transactionId});},
    commit:async transactionId=>{
      const result=await tables.updateTransaction({transactionId,commit:true});
      if(result.status!=="committed")throw new Error("Commit not confirmed");
    },
    rollback:async transactionId=>{await tables.updateTransaction({transactionId,rollback:true});}
  };
}

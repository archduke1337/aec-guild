import "server-only";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { consume, rateWindow, type Counter } from "./login-rate";

export async function allowLogin(email:string, secret:string,purpose:"login"|"mfa"|"recovery"|"reset"|"intake"="login") {
  const {tables,databaseId}=createRuntimeClient();
  const tableId="rate_limit_buckets";
  const counter:Counter={
    create:async(rowId,windowEnd)=>{
      const row=await tables.createRow({databaseId,tableId,rowId,data:{windowEnd,hits:1},permissions:[]});
      return row.hits;
    },
    increment:async rowId=>{
      const row=await tables.incrementRowColumn({databaseId,tableId,rowId,column:"hits",value:1});
      return row.hits;
    },
  };
  // Global first: limits creation of random per-email buckets. Fail closed if DB unavailable.
  const now=Date.now();
  return await consume(counter,rateWindow(secret,"global",email,now,purpose)) && await consume(counter,rateWindow(secret,"account",email,now,purpose));
}

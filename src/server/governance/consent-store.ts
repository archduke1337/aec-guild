import "server-only";
import { Query,type TablesDB } from "node-appwrite";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { consentRow,currentGrant,type ConsentScope,type ConsentSubject,type ConsentPurpose } from "@/domains/governance/consent";

export type DataAccess={tables:TablesDB;databaseId:string};
const fields=["$id","teamId","subjectType","subjectId","scopeRef","purpose","policyVersion","status","grantedAt","withdrawnAt","eventOf","verificationRef","recordedBy","reasonCode"];
/** Never infer consent from a missing, truncated, malformed or stale ledger. */
export async function readGrant(db:DataAccess,scope:ConsentScope,transactionId?:string){
  const result=await db.tables.listRows({databaseId:db.databaseId,tableId:"consent_records",queries:[
    Query.equal("teamId",scope.teamId),Query.equal("subjectId",scope.subjectId),Query.equal("purpose",scope.purpose),Query.limit(10),Query.select(fields)
  ],total:true,ttl:0,...(transactionId?{transactionId}:{})});
  if(result.total!==result.rows.length)return null;
  return currentGrant(result.rows,scope);
}
export async function activeConsentSubjects(teamId:string,subjectType:ConsentSubject,purpose:ConsentPurpose,ids:string[]){
  if(!ids.length)return new Set<string>();
  if(ids.length>25)throw new Error("Consent read limit");
  const {tables,databaseId}=createRuntimeClient();
  const result=await tables.listRows({databaseId,tableId:"consent_records",queries:[
    Query.equal("teamId",teamId),Query.equal("subjectId",ids),Query.equal("purpose",purpose),Query.limit(100),Query.select(fields)
  ],total:true,ttl:0});
  if(result.total!==result.rows.length)return new Set<string>();
  const rows=result.rows.map(row=>consentRow.parse(row));
  return new Set(ids.filter(subjectId=>currentGrant(rows.filter(row=>row.subjectId===subjectId),{teamId,subjectType,purpose,subjectId})!==null));
}

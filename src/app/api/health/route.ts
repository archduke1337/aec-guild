import { Query } from "node-appwrite";
import { getAuthConfig } from "@/config/appwrite-env";
import { createRuntimeClient } from "@/server/appwrite/clients";
export const runtime = "nodejs";
export const dynamic="force-dynamic";
export async function GET() {
  const headers={"Cache-Control":"no-store"};
  if(!getAuthConfig(process.env))return Response.json({status:"ok",slice:"account-portals",integrationReady:false},{headers});
  try{
    // No row content is sent to the caller. Probe only provider connectivity
    // and runtime privilege, not the separate recruitment release gates.
    const {tables,databaseId}=createRuntimeClient();
    await tables.listRows({databaseId,tableId:"rate_limit_buckets",queries:[Query.select(["$id"]),Query.limit(1)],total:false,ttl:0});
    return Response.json({status:"ok",slice:"account-portals",integrationReady:true},{headers});
  }catch{
    return Response.json({status:"degraded",slice:"account-portals",integrationReady:false},{status:503,headers});
  }
}

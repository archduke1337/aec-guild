import { Query } from "node-appwrite";
import { provisionClient } from "./appwrite-schema.mjs";
try {
  const apply=process.argv.includes("--apply");
  if(apply&&!process.argv.includes("--confirm-project="+process.env.APPWRITE_PROJECT_ID))throw new Error("Apply requires --confirm-project=<exact project ID>");
  const {tables,databaseId}=provisionClient(process.env);
  const tableId="rate_limit_buckets";
  // Only expired rate counters; do not delete operational records or active windows.
  const cutoff=new Date(Date.now()-24*60*60*1000).toISOString();
  const result=await tables.listRows({databaseId,tableId,queries:[Query.lessThan("windowEnd",cutoff),Query.limit(100),Query.select(["$id","windowEnd"])],total:false,ttl:0});
  let deleted=0;
  if(apply)for(const row of result.rows){
    if(!Number.isFinite(Date.parse(row.windowEnd))||Date.parse(row.windowEnd)>=Date.parse(cutoff))throw new Error("Unexpected counter window");
    await tables.deleteRow({databaseId,tableId,rowId:row.$id});
    deleted++;
  }
  console.log(apply?"Deleted expired rate counters: "+deleted:"Eligible expired rate counters in first batch: "+result.rows.length+" (no writes)");
}catch(error){console.error("Prune stopped:",error?.code?"Provider status "+error.code:error instanceof Error?error.message:"Unexpected error");process.exitCode=1;}

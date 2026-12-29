import {Client,TablesDB,Query} from "node-appwrite";
import {createHash,randomUUID} from "node:crypto";
const env=process.env;
const id=(value)=>typeof value==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/.test(value);
const rowId=(value)=>createHash("sha256").update(value).digest("hex").slice(0,36);
try{
  const apply=process.argv.includes("--apply"),projectId=env.APPWRITE_PROJECT_ID,databaseId=env.APPWRITE_DATABASE_ID,teamId=env.APPWRITE_STAFF_TEAM_ID,key=env.APPWRITE_JOB_EXPIRY_API_KEY;
  if(!apply&&!process.argv.includes("--plan"))throw Error("Use --plan (read-only) or --apply --confirm-project=<id>.");
  if(apply&&(env.AEC_JOB_EXPIRY_ENABLED!=="true"||!process.argv.includes("--confirm-project="+projectId)))throw Error("Apply requires explicit expiry gate and project confirmation.");
  if(![projectId,databaseId,teamId].every(id)||!key||[env.APPWRITE_API_KEY,env.APPWRITE_RUNTIME_API_KEY,env.APPWRITE_AUTH_API_KEY,env.APPWRITE_PROVISIONING_API_KEY,env.APPWRITE_NOTIFICATION_API_KEY].includes(key))throw Error("Dedicated expiry credentials and exact project/database/team required.");
  const endpoint=new URL(env.APPWRITE_ENDPOINT??"");
  if(endpoint.protocol!=="https:"||endpoint.username||endpoint.password||endpoint.search||endpoint.hash||!endpoint.pathname.replace(/\/$/,"").endsWith("/v1"))throw Error("HTTPS Appwrite endpoint required.");
  const tables=new TablesDB(new Client().setEndpoint(endpoint.href.replace(/\/$/,"")).setProject(projectId).setKey(key));
  const cutoff=new Date().toISOString(),tableId="jobs";
  const due=await tables.listRows({databaseId,tableId,queries:[Query.equal("teamId",teamId),Query.equal("status","published"),Query.lessThanEqual("expiresAt",cutoff),Query.limit(50),Query.orderAsc("expiresAt")],total:false,ttl:0});
  let expired=0,skipped=0;
  if(apply)for(const candidate of due.rows){
    if(!id(candidate.$id))throw Error("Unexpected job identifier.");
    const tx=(await tables.createTransaction({ttl:60})).$id;let attempted=false;
    try{
      const row=await tables.getRow({databaseId,tableId,rowId:candidate.$id,transactionId:tx});
      if(row.$id!==candidate.$id||row.teamId!==teamId||row.status!=="published"||!Number.isFinite(Date.parse(row.expiresAt))||Date.parse(row.expiresAt)>Date.parse(cutoff)||!Number.isInteger(row.revision)||row.revision<1||row.revision>=2147483647){
        await tables.updateTransaction({transactionId:tx,rollback:true});skipped++;continue;
      }
      await tables.updateRow({databaseId,tableId,rowId:row.$id,transactionId:tx,permissions:[],data:{status:"expired",revision:row.revision+1,closedAt:cutoff,closureReason:"Application deadline elapsed"}});
      await tables.createRow({databaseId,tableId:"audit_logs",rowId:rowId("job-expiry:"+teamId+":"+row.$id+":"+row.revision),transactionId:tx,permissions:[],data:{actorType:"system",action:"job.expire",resourceType:"job",resourceId:row.$id,outcome:"allowed",correlationId:randomUUID(),occurredAt:cutoff}});
      attempted=true;
      if((await tables.updateTransaction({transactionId:tx,commit:true})).status!=="committed")throw Error("Unconfirmed commit.");
      expired++;
    }catch(e){
      if(!attempted)try{await tables.updateTransaction({transactionId:tx,rollback:true});}catch{/* TTL */}
      if(e?.code===409){skipped++;continue;}
      throw e;
    }
  }
  console.log(apply?"Expired jobs: "+expired+"; skipped/conflicted: "+skipped+(due.rows.length===50?"; WARNING: batch limit reached, re-run to process remaining rows":""):"Eligible jobs in first batch: "+due.rows.length+" (no writes)");
}catch(e){console.error("Expiry reconciliation stopped:",e?.code?"Provider status "+e.code:"Check credentials, flags and provider state.");process.exitCode=1;}

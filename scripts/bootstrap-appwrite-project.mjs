// New/partially provisioned Appwrite project only; never alters existing resources.
// Production-safe metadata checks, not a substitute for isolated staging tests.
import { pathToFileURL } from "node:url";
import { Storage, Teams, Query, Client, TablesDB } from "node-appwrite";
import { manifest, validateManifest, provisionClient, find, verifyTable, verifyColumn, verifyIndex } from "./appwrite-schema.mjs";

export function bulkTable(databaseId, spec) {
  // Appwrite 2.8 bulk createTable expects legacy 'attributes' in index inputs;
  // getTable exposes canonical 'columns'. Regular createIndex uses columns.
  return {databaseId,tableId:spec.id,name:spec.id,permissions:[],rowSecurity:true,enabled:false,
    columns:spec.columns,indexes:spec.indexes.map(i=>({key:i.key,type:i.type,attributes:i.columns}))};
}
export function verifySnapshot(table,spec) {
  verifyTable(table,spec.id);
  if(table.$id!==spec.id || table.name!==spec.id ||
     !Array.isArray(table.columns)||table.columns.length!==spec.columns.length ||
     !Array.isArray(table.indexes)||table.indexes.length!==spec.indexes.length)throw Error("Unexpected or incomplete table snapshot: "+spec.id);
  for(const expected of spec.columns){
    const matches=table.columns.filter(c=>c.key===expected.key);
    if(matches.length!==1||matches[0].status!=="available")throw Error("Missing/unavailable column: "+spec.id+"."+expected.key);
    verifyColumn(matches[0],expected,spec.id+"."+expected.key);
  }
  for(const expected of spec.indexes){
    const matches=table.indexes.filter(i=>i.key===expected.key);
    if(matches.length!==1||matches[0].status!=="available")throw Error("Missing/unavailable index: "+spec.id+"."+expected.key);
    verifyIndex(matches[0],expected,spec.id+"."+expected.key);
    if(matches[0].lengths?.some(n=>n!==0)||matches[0].orders?.some(o=>o!=="ASC"))throw Error("Index prefix/order drift: "+spec.id+"."+expected.key);
  }
}
const id = v => typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/.test(v);
const ids = env => {
  const x=[env.APPWRITE_STAFF_TEAM_ID,env.APPWRITE_VERIFICATION_BUCKET_ID,env.APPWRITE_PRIVATE_INTAKE_BUCKET_ID,env.APPWRITE_PUBLIC_ASSETS_BUCKET_ID];
  if(!x.every(id)||new Set(x).size!==x.length)throw Error("Expected distinct, valid team and bucket IDs");
  return x;
};
export function bucketSpecs(env){
  const [,verification,intake,assets]=ids(env);
  const base={permissions:[],fileSecurity:true,maximumFileSize:3145728,compression:"none",encryption:true,antivirus:true,transformations:false};
  return [
    {...base,bucketId:verification,name:"AEC Guild verification evidence",enabled:true,allowedFileExtensions:["pdf"]},
    {...base,bucketId:intake,name:"AEC Guild private intake (reserved)",enabled:false,allowedFileExtensions:["pdf"]},
    {...base,bucketId:assets,name:"AEC Guild assets (reserved)",enabled:false,allowedFileExtensions:["png","jpg","jpeg","webp"]},
  ];
}
export function verifyBucket(bucket,spec){
  if(bucket.$id!==spec.bucketId||bucket.name!==spec.name||bucket.enabled!==spec.enabled||bucket.fileSecurity!==true||
      !Array.isArray(bucket.$permissions)||bucket.$permissions.length||bucket.maximumFileSize!==spec.maximumFileSize||
      JSON.stringify([...bucket.allowedFileExtensions].sort())!==JSON.stringify([...spec.allowedFileExtensions].sort())||
      bucket.encryption!==true||bucket.antivirus!==true||bucket.transformations!==false||bucket.compression!==spec.compression)throw Error("Bucket configuration drift: "+spec.bucketId);
}
async function chunks(items,n,fn){
  for(let i=0;i<items.length;i+=n) {
    const results=await Promise.allSettled(items.slice(i,i+n).map(fn));
    const failure=results.find(r=>r.status==="rejected");
    if(failure)throw failure.reason; // finish in-flight cohort; don't start another
  }
}
export async function bootstrap(env,{apply=false,verify=false}={}){
  if(apply&&verify)throw Error("Apply and verify are mutually exclusive");
  validateManifest(manifest);
  const [teamId]=ids(env),specs=bucketSpecs(env),{tables,client,databaseId}=provisionClient(env);
  const storage=new Storage(client),teams=new Teams(client);
  const db=await find(()=>tables.get({databaseId}));
  if(db&&(db.$id!==databaseId||db.enabled!==true||db.name!=="AEC Guild"))throw Error("Database configuration drift");
  const current=db?await tables.listTables({databaseId,queries:[Query.limit(100)]}):{total:0,tables:[]};
  if(current.total!==current.tables.length||current.tables.some(t=>!manifest.tables.some(s=>s.id===t.$id)))throw Error("Unexpected database inventory");
  const existing=new Set(current.tables.map(t=>t.$id));const missing=manifest.tables.filter(t=>!existing.has(t.id));
  // Validate all pre-existing tables and resources before applying anything.
  await chunks(manifest.tables.filter(t=>existing.has(t.id)),3,async spec=>verifySnapshot(await tables.getTable({databaseId,tableId:spec.id}),spec));
  let team=await find(()=>teams.get({teamId}));
  if(team&&(team.$id!==teamId||team.name!=="AEC Guild Staff"))throw Error("Staff team settings drift");
  const missingBuckets=[];
  for(const s of specs){
    const b=await find(()=>storage.getBucket({bucketId:s.bucketId}));
    if(!b)missingBuckets.push(s);else verifyBucket(b,s);
  }
  const plan={missingDatabase:!db,missingTables:missing.map(t=>t.id),missingStaffTeam:!team,missingBuckets:missingBuckets.map(b=>b.bucketId)};
  console.log("Plan:",JSON.stringify(plan));
  if(!apply){
    if(verify&&(plan.missingDatabase||plan.missingTables.length||plan.missingStaffTeam||plan.missingBuckets.length))throw Error("Project bootstrap incomplete");
    return plan;
  }
  if(!db)await tables.create({databaseId,name:"AEC Guild",enabled:true});
  // A tiny bounded cohort avoids flooding the self-hosted server.
  await chunks(missing,2,async spec=>{
    const made=await tables.createTable(bulkTable(databaseId,spec));
    verifySnapshot(made,spec);
    verifySnapshot(await tables.getTable({databaseId,tableId:spec.id}),spec);
    console.log("Verified table:",spec.id,spec.columns.length,spec.indexes.length);
  });
  if(!team) {
    team=await teams.create({teamId,name:"AEC Guild Staff",roles:[]});
    if(team.$id!==teamId||team.name!=="AEC Guild Staff"||team.total!==0)throw Error("Unexpected newly created team");
    console.log("Created empty staff team:",teamId);
  }
  for(const s of missingBuckets){
    verifyBucket(await storage.createBucket(s),s);
    verifyBucket(await storage.getBucket({bucketId:s.bucketId}),s);
    console.log("Verified bucket:",s.bucketId);
  }
  return plan;
}
// Separate explicit operator action for fresh, empty, known schema only.
export async function lockdownEmptyTables(env){
  const {tables,databaseId}=provisionClient(env);
  const db=await tables.get({databaseId});
  if(db.$id!==databaseId||db.enabled!==true||db.name!=="AEC Guild")throw Error("Database configuration drift");
  const snapshot=await tables.listTables({databaseId,queries:[Query.limit(100)]});
  if(snapshot.total!==manifest.tables.length||snapshot.tables.length!==manifest.tables.length||
     new Set(snapshot.tables.map(t=>t.$id)).size!==manifest.tables.length)throw Error("Unexpected table inventory");
  const pending=[];
  for(const spec of manifest.tables){
    const t=snapshot.tables.find(t=>t.$id===spec.id);
    if(!t||t.rowSecurity!==true||!Array.isArray(t.$permissions)||t.$permissions.length)throw Error("Unexpected table grants: "+spec.id);
    // Validate entire expected shape, relaxing only the enablement bit we are repairing.
    verifySnapshot({...t,enabled:false},spec);
    if(t.enabled===true){
      const rows=await tables.listRows({databaseId,tableId:t.$id,queries:[Query.limit(1),Query.select(["$id"])]});
      if(rows.total!==0||rows.rows.length)throw Error("Nonempty table; manual review required: "+spec.id);
      pending.push(t.$id);
    }
  }
  for(const tableId of pending){
    // Never change any schema or add grants. Re-read before and after the update.
    const t=await tables.getTable({databaseId,tableId});
    if(t.rowSecurity!==true||t.$permissions.length)throw Error("Table grants changed: "+tableId);
    const rows=await tables.listRows({databaseId,tableId,queries:[Query.limit(1),Query.select(["$id"])]});
    if(rows.total!==0||rows.rows.length)throw Error("Table no longer empty: "+tableId);
    if(t.enabled!==false)await tables.updateTable({databaseId,tableId,permissions:[],rowSecurity:true,enabled:false,purge:true});
    verifySnapshot(await tables.getTable({databaseId,tableId}),manifest.tables.find(s=>s.id===tableId));
    console.log("Re-locked empty table:",tableId);
  }
  return {relocked:pending};
}
// Read-only verification of deliberate containment following provider drift.
// Does not enable a database, bucket or table; never counts as release approval.
export async function verifyContained(env){
  validateManifest(manifest);
  const [teamId]=ids(env),{tables,client,databaseId}=provisionClient(env);
  const db=await tables.get({databaseId});
  if(db.$id!==databaseId||db.name!=="AEC Guild"||db.enabled!==false)throw Error("Database containment not verified");
  const result=await tables.listTables({databaseId,queries:[Query.limit(100)]});
  if(result.total!==manifest.tables.length||result.tables.length!==manifest.tables.length)throw Error("Unexpected table inventory");
  const disabled=result.tables.filter(t=>t.enabled===false).length;
  if(disabled!==manifest.tables.length)throw Error("Contained table enablement drift");
  for(const spec of manifest.tables){
    const matches=result.tables.filter(t=>t.$id===spec.id);
    if(matches.length!==1)throw Error("Unexpected table ID: "+spec.id);
    verifySnapshot(matches[0],spec);
  }
  const storage=new Storage(client);
  for(const spec of bucketSpecs(env))verifyBucket(await storage.getBucket({bucketId:spec.bucketId}),{...spec,enabled:false});
  const team=await new Teams(client).get({teamId});
  if(team.$id!==teamId||team.name!=="AEC Guild Staff")throw Error("Staff team settings drift");
  return {databaseEnabled:false,tables:result.total,columns:result.tables.reduce((n,t)=>n+t.columns.length,0),
    indexes:result.tables.reduce((n,t)=>n+t.indexes.length,0),disabledTables:disabled,disabledBuckets:3,staffMembers:team.total};
}
// Only lists IDs or checks denied reads. Never writes rows, files or sessions.
export async function checkReadDenials(env){
  const {tables,client,databaseId}=provisionClient(env);
  const anon=new Client().setEndpoint(client.config.endpoint).setProject(client.config.project);
  const anonTables=new TablesDB(anon),anonStorage=new Storage(anon);
  // A Cloudflare/WAF error is not Appwrite authorization evidence. Empty 200
  // list results also cannot prove nonempty records are protected.
  const isDenied=e=>[401,403,404].includes(e?.code)&&/^[a-z]+(?:_[a-z]+)+$/.test(String(e?.type??""))&&
    /(?:unauthorized|forbidden|permission|not_found)/.test(e.type);
  let adminRead=0,anonymousDenied=0,anonymousEmpty=0,bucketsDenied=0,bucketsEmpty=0;
  await chunks(manifest.tables,3,async spec=>{
    await tables.listRows({databaseId,tableId:spec.id,queries:[Query.limit(1),Query.select(["$id"])]});adminRead++;
    let response;
    try{response=await anonTables.listRows({databaseId,tableId:spec.id,queries:[Query.limit(1),Query.select(["$id"])]});}
    catch(e){if(!isDenied(e))throw e;anonymousDenied++;return;}
    if(response.total!==0||!Array.isArray(response.rows)||response.rows.length)throw Error("Anonymous table list returned records: "+spec.id);
    anonymousEmpty++;
  });
  for(const spec of bucketSpecs(env)){
    let response;
    try{response=await anonStorage.listFiles({bucketId:spec.bucketId,queries:[Query.limit(1)]});}
    catch(e){if(!isDenied(e))throw e;bucketsDenied++;continue;}
    if(response.total!==0||!Array.isArray(response.files)||response.files.length)throw Error("Anonymous bucket list returned files: "+spec.bucketId);
    bucketsEmpty++;
  }
  return {adminRead,anonymousDenied,anonymousEmpty,bucketsDenied,bucketsEmpty,
    strictDenialsPassed:anonymousDenied===manifest.tables.length&&bucketsDenied===bucketSpecs(env).length};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const apply=process.argv.includes("--apply"),verify=process.argv.includes("--verify"),denials=process.argv.includes("--read-denials"),lockdown=process.argv.includes("--lockdown-empty-tables"),contained=process.argv.includes("--verify-contained");
    if((apply||verify||denials||lockdown||contained)&&!process.argv.includes("--confirm-project="+process.env.APPWRITE_PROJECT_ID))throw Error("Exact project confirmation required");
    if((apply&&denials)||(lockdown&&(apply||verify||denials||contained))||(contained&&(apply||verify)))throw Error("Run lockdown/apply and independent verification separately");
    if(lockdown)console.log("Lockdown:",JSON.stringify(await lockdownEmptyTables(process.env)));
    else if(contained)console.log("Contained metadata:",JSON.stringify(await verifyContained(process.env)));
    else await bootstrap(process.env,{apply,verify:verify||denials});
    if(denials){
      const outcome=await checkReadDenials(process.env);
      console.log("Metadata/read-only access checks:",JSON.stringify(outcome));
      if(!outcome.strictDenialsPassed)throw Error("Empty anonymous list success is not strict authorization denial; release gate remains closed");
    }
  }catch(e){console.error("Bootstrap stopped:",e?.code?"Provider status "+e.code+" ("+String(e.type??"unknown").slice(0,100)+")":String(e?.message??"unknown").slice(0,200));process.exitCode=1}
}

import { readFile } from "node:fs/promises";
import { Client, TablesDB, Query } from "node-appwrite";

const baseManifest = JSON.parse(await readFile(new URL("../appwrite/schema/001-phase-one.json", import.meta.url), "utf8"));
const deltaManifest = JSON.parse(await readFile(new URL("../appwrite/schema/002-phase-two.json", import.meta.url), "utf8"));
const phaseThreeManifest=JSON.parse(await readFile(new URL("../appwrite/schema/003-phase-three.json",import.meta.url),"utf8"));
const phaseFourManifest=JSON.parse(await readFile(new URL("../appwrite/schema/004-phase-four.json",import.meta.url),"utf8"));
const phaseFiveManifest=JSON.parse(await readFile(new URL("../appwrite/schema/005-phase-five.json",import.meta.url),"utf8"));
const phaseSixManifest=JSON.parse(await readFile(new URL("../appwrite/schema/006-phase-six.json",import.meta.url),"utf8"));
const phaseSevenManifest=JSON.parse(await readFile(new URL("../appwrite/schema/007-portals.json",import.meta.url),"utf8"));
const phaseEightManifest=JSON.parse(await readFile(new URL("../appwrite/schema/008-portal-recruitment.json",import.meta.url),"utf8"));
const phaseNineManifest=JSON.parse(await readFile(new URL("../appwrite/schema/009-account-governance.json",import.meta.url),"utf8"));
const phaseTenManifest=JSON.parse(await readFile(new URL("../appwrite/schema/010-commercial.json",import.meta.url),"utf8"));
export function mergeManifest(base, delta) {
  if (delta.version!==base.version+1 || ![2,3,4,5,6,7,8,9,10].includes(delta.version)) throw new Error("Unexpected migration versions");
  const result=structuredClone(base);
  for(const update of delta.tables) {
    const table=result.tables.find(item=>item.id===update.id);
    if(!table){
      if(![3,5,7,9,10].includes(delta.version))throw new Error("Unknown migration target: "+update.id);
      result.tables.push(structuredClone(update));continue;
    }
    for(const column of update.columns){
      if(column.required || table.columns.some(old=>old.key===column.key)) throw new Error("Migration must add optional columns only: "+update.id);
      table.columns.push(column);
    }
    for(const index of update.indexes){
      if(table.indexes.some(old=>old.key===index.key)) throw new Error("Migration may not replace indexes: "+update.id);
      table.indexes.push(index);
    }
  }
  return {...result,version:delta.version};
}
export const manifest=mergeManifest(mergeManifest(mergeManifest(mergeManifest(mergeManifest(mergeManifest(mergeManifest(mergeManifest(mergeManifest(baseManifest,deltaManifest),phaseThreeManifest),phaseFourManifest),phaseFiveManifest),phaseSixManifest),phaseSevenManifest),phaseEightManifest),phaseNineManifest),phaseTenManifest);
const isId = value => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/.test(value);
export const notFound = error => error?.code === 404;
export async function find(fn) {
  try { return await fn(); } catch (error) { if (notFound(error)) return null; throw error; }
}
export function provisionClient(env) {
  const endpoint = new URL(env.APPWRITE_ENDPOINT ?? "");
  if (endpoint.protocol !== "https:" || !endpoint.pathname.replace(/\/$/, "").endsWith("/v1") || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) throw new Error("Invalid endpoint");
  if (!isId(env.APPWRITE_PROJECT_ID) || !isId(env.APPWRITE_DATABASE_ID) || !env.APPWRITE_PROVISIONING_API_KEY) throw new Error("Missing or invalid provisioning configuration");
  if([env.APPWRITE_API_KEY,env.APPWRITE_RUNTIME_API_KEY,env.APPWRITE_AUTH_API_KEY,env.APPWRITE_NOTIFICATION_API_KEY,env.APPWRITE_EVIDENCE_FILES_API_KEY,env.APPWRITE_EVIDENCE_SCANNER_API_KEY,env.APPWRITE_JOB_EXPIRY_API_KEY].includes(env.APPWRITE_PROVISIONING_API_KEY))throw new Error("Provisioning key must be separate");
  const client = new Client().setEndpoint(endpoint.href.replace(/\/$/,"")).setProject(env.APPWRITE_PROJECT_ID).setKey(env.APPWRITE_PROVISIONING_API_KEY);
  return {client, tables:new TablesDB(client), databaseId:env.APPWRITE_DATABASE_ID};
}

export function validateManifest(schema) {
  const tableIds = new Set();
  if (![1,2,3,4,5,6,7,8,9,10].includes(schema.version) || !Array.isArray(schema.tables) || !schema.tables.length) throw new Error("Invalid schema manifest");
  for (const table of schema.tables) {
    if (!isId(table.id) || tableIds.has(table.id)) throw new Error("Duplicate/invalid table");
    tableIds.add(table.id);
    const columns = new Set(), indexes = new Set();
    for (const field of table.columns) {
      if (!isId(field.key) || columns.has(field.key) || typeof field.required !== "boolean" || !["varchar","boolean","integer","datetime","text"].includes(field.type)) throw new Error("Invalid column: " + table.id);
      if (field.type === "varchar" && (!Number.isInteger(field.size) || field.size < 1 || field.size > 4096)) throw new Error("Invalid varchar size");
      if (field.type === "integer" && (!Number.isSafeInteger(field.min) || !Number.isSafeInteger(field.max) || field.min > field.max)) throw new Error("Invalid integer range");
      columns.add(field.key);
    }
    for (const index of table.indexes) {
      if (!isId(index.key) || indexes.has(index.key) || !["key","unique"].includes(index.type) || !index.columns.length || !index.columns.every(key => columns.has(key))) throw new Error("Invalid index: " + table.id);
      indexes.add(index.key);
    }
  }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function ready(get, label) {
  // Never attempt destructive repairs or continue through failure/drift.
  for (let attempt=0; attempt<120; attempt++) {
    const item = await find(get);
    if (item?.status === "available") return item;
    if (item && !["processing"].includes(item.status)) throw new Error("Schema item not available: " + label);
    await sleep(1000);
  }
  throw new Error("Timed out waiting for " + label);
}
export function verifyTable(table, id, enabledPrivateTables=false) {
  // All V1 tables are disabled for direct end-user SDK access (API-key SDK remains usable).
  if (table.$id!==id || table.enabled !== enabledPrivateTables || table.rowSecurity !== true || !Array.isArray(table.$permissions) || table.$permissions.length) throw new Error("Unsafe permissions/table settings: " + id);
}
export function verifyColumn(existing, field, label) {
  const accepted = field.type === "varchar" ? ["varchar","string"] : field.type === "text" ? ["text","string"] : [field.type];
  if (!accepted.includes(existing.type) || existing.required !== field.required || existing.array === true || existing.default != null ||
      (field.type === "varchar" && (existing.size !== field.size || existing.encrypt === true)) ||
      (field.type === "integer" && (Number(existing.min) !== field.min || Number(existing.max) !== field.max)) ||
      (field.type === "text" && existing.type !== "text" && existing.format !== "text")) throw new Error("Column drift: " + label);
}
export function verifyIndex(existing,index,label) {
  if (existing.type !== index.type || JSON.stringify(existing.columns) !== JSON.stringify(index.columns)) throw new Error("Index drift: " + label);
}
async function createColumn(tables, databaseId, tableId, field) {
  const common = {databaseId,tableId,key:field.key,required:field.required};
  switch (field.type) {
    case "varchar": return tables.createVarcharColumn({...common,size:field.size});
    case "integer": return tables.createIntegerColumn({...common,min:field.min,max:field.max});
    case "boolean": return tables.createBooleanColumn(common);
    case "datetime": return tables.createDatetimeColumn(common);
    case "text": return tables.createTextColumn(common);
    default: throw new Error("Unsupported column");
  }
}
/** Compare a complete provider snapshot before starting any additive writes. */
export function inspectManifest(snapshot,{enabledPrivateTables=false}={}){
  if(snapshot.total!==snapshot.tables.length||snapshot.tables.some(t=>!manifest.tables.some(s=>s.id===t.$id)))throw Error("Unexpected database inventory");
  const missingTables=[],missingColumns=[],missingIndexes=[];
  for(const spec of manifest.tables){
    const table=snapshot.tables.find(r=>r.$id===spec.id);
    if(!table){missingTables.push(spec);continue;}
    verifyTable(table,spec.id,enabledPrivateTables);
    if(!Array.isArray(table.columns)||!Array.isArray(table.indexes)||table.columns.some(c=>!spec.columns.some(x=>x.key===c.key))||table.indexes.some(i=>!spec.indexes.some(x=>x.key===i.key)))throw Error("Unexpected schema items: "+spec.id);
    for(const field of spec.columns){
      const matches=table.columns.filter(c=>c.key===field.key);
      if(matches.length===0){if(field.required)throw Error("Required column drift: "+spec.id+"."+field.key);missingColumns.push({tableId:spec.id,field});continue;}
      if(matches.length!==1||matches[0].status!=="available")throw Error("Invalid column state: "+spec.id+"."+field.key);
      verifyColumn(matches[0],field,spec.id+"."+field.key);
    }
    for(const index of spec.indexes){
      const matches=table.indexes.filter(i=>i.key===index.key);
      if(matches.length===0){missingIndexes.push({tableId:spec.id,index});continue;}
      if(matches.length!==1||matches[0].status!=="available")throw Error("Invalid index state: "+spec.id+"."+index.key);
      verifyIndex(matches[0],index,spec.id+"."+index.key);
      if(matches[0].lengths?.some(n=>n!==0)||matches[0].orders?.some(o=>o!=="ASC"))throw Error("Index prefix/order drift: "+spec.id+"."+index.key);
    }
  }
  return {missingTables,missingColumns,missingIndexes};
}
export function bulkTablePayload(databaseId,spec,enabledPrivateTables=false){
  return {databaseId,tableId:spec.id,name:spec.id,permissions:[],rowSecurity:true,enabled:enabledPrivateTables,columns:spec.columns,indexes:spec.indexes.map(i=>({key:i.key,type:i.type,attributes:i.columns}))};
}
export async function migrate({tables,databaseId}, {apply=false,enabledPrivateTables=false}={}) {
  validateManifest(manifest);
  const db=await find(()=>tables.get({databaseId}));
  if(db&&(db.$id!==databaseId||db.enabled!==true))throw Error("Database ID or enabled state drift");
  if(!db&&!apply)return {missingDatabase:true,tables:manifest.tables.map(t=>t.id)};
  const snapshot=()=>tables.listTables({databaseId,queries:[Query.limit(100)],total:true});
  const plan=inspectManifest(db?await snapshot():{total:0,tables:[]},{enabledPrivateTables});
  const changes=plan.missingTables.length+plan.missingColumns.length+plan.missingIndexes.length;
  console.log("Missing tables:",plan.missingTables.map(t=>t.id).join(",")||"none","optional columns:",plan.missingColumns.length,"indexes:",plan.missingIndexes.length);
  if(!apply)return {changes};
  if(!db)await tables.create({databaseId,name:"AEC Guild",enabled:true});
  // Bulk creates only entirely absent tables; existing tables receive only
  // manifest-approved optional columns and indexes, never permission edits.
  for(const spec of plan.missingTables){
    await tables.createTable(bulkTablePayload(databaseId,spec,enabledPrivateTables));
    console.log("Created table:",spec.id);
  }
  for(const {tableId,field} of plan.missingColumns){
    await createColumn(tables,databaseId,tableId,field);
    verifyColumn(await ready(()=>tables.getColumn({databaseId,tableId,key:field.key}),tableId+"."+field.key),field,tableId+"."+field.key);
    console.log("Added optional column:",tableId,field.key);
  }
  for(const {tableId,index} of plan.missingIndexes){
    await tables.createIndex({databaseId,tableId,key:index.key,type:index.type,columns:index.columns});
    verifyIndex(await ready(()=>tables.getIndex({databaseId,tableId,key:index.key}),tableId+"."+index.key),index,tableId+"."+index.key);
    console.log("Added index:",tableId,index.key);
  }
  const final=inspectManifest(await snapshot(),{enabledPrivateTables});
  if(final.missingTables.length||final.missingColumns.length||final.missingIndexes.length)throw Error("Post-migration inventory incomplete");
  console.log("Verified schema v"+manifest.version+": "+manifest.tables.length+" private tables");
  return {changes};
}

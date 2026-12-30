import { readFile } from "node:fs/promises";
import { Client, TablesDB } from "node-appwrite";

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
export function verifyTable(table, id) {
  // All V1 tables are disabled for direct end-user SDK access (API-key SDK remains usable).
  if (table.enabled !== false || table.rowSecurity !== true || !Array.isArray(table.$permissions) || table.$permissions.length) throw new Error("Unsafe permissions/table settings: " + id);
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
export async function migrate({tables,databaseId}, {apply=false}={}) {
  validateManifest(manifest);
  const db = await find(() => tables.get({databaseId}));
  if(db&&(db.$id!==databaseId||db.enabled!==true))throw new Error("Database ID or enabled state drift");
  if (!db && apply) await tables.create({databaseId,name:"AEC Guild",enabled:true});
  if (!db && !apply) return {missingDatabase:true,tables:manifest.tables.map(table=>table.id)};
  let changes=0;
  for (const spec of manifest.tables) {
    let table = await find(()=>tables.getTable({databaseId,tableId:spec.id}));
    if (!table) {
      changes++;
      if (!apply) { console.log("Missing table:",spec.id); continue; }
      table = await tables.createTable({databaseId,tableId:spec.id,name:spec.id,permissions:[],rowSecurity:true,enabled:false});
    }
    verifyTable(table,spec.id);
    for (const field of spec.columns) {
      const get=()=>tables.getColumn({databaseId,tableId:spec.id,key:field.key});
      const item=await find(get);
      if (!item) {
        changes++;
        if (!apply) { console.log("Missing column:",spec.id,field.key); continue; }
        await createColumn(tables,databaseId,spec.id,field);
      }
      if (apply) verifyColumn(await ready(get,spec.id+"."+field.key),field,spec.id+"."+field.key);
      else { if(item.status!=="available") throw new Error("Column not available: "+spec.id+"."+field.key); verifyColumn(item,field,spec.id+"."+field.key); }
    }
    for (const index of spec.indexes) {
      const get=()=>tables.getIndex({databaseId,tableId:spec.id,key:index.key});
      const item=await find(get);
      if(!item) {
        changes++;
        if(!apply) { console.log("Missing index:",spec.id,index.key);continue; }
        await tables.createIndex({databaseId,tableId:spec.id,key:index.key,type:index.type,columns:index.columns});
      }
      if(apply) verifyIndex(await ready(get,spec.id+"."+index.key),index,spec.id+"."+index.key);
      else { if(item.status!=="available") throw new Error("Index not available: "+spec.id+"."+index.key); verifyIndex(item,index,spec.id+"."+index.key); }
    }
    console.log("Checked:",spec.id);
  }
  return {changes};
}

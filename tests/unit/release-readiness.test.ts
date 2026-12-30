import {describe,it,expect} from "vitest";
import {canonicalPageUrl} from "@/config/canonical-origin";
import {workspaceCapabilities,workspaceModules} from "@/config/workspace-modules";
import type {StaffIdentity} from "@/domains/identity/staff";
import {inspectManifest,bulkTablePayload,manifest} from "../../scripts/appwrite-schema.mjs";
const env={VERCEL_ENV:"production",APP_BASE_URL:"https://guild.example.invalid"};
describe("production origin and schema policy",()=>{
 it("canonicalizes safe alias navigation but never unsafe methods or preview",()=>{
  expect(canonicalPageUrl(env,"alias.example.invalid","/workspace/login","?notice=failed","GET")?.href).toBe("https://guild.example.invalid/workspace/login?notice=failed");
  expect(canonicalPageUrl(env,"alias.example.invalid","//external.example.invalid","","GET")?.origin).toBe("https://guild.example.invalid");
  expect(canonicalPageUrl(env,"guild.example.invalid","/workspace/login","","GET")).toBeNull();
  expect(canonicalPageUrl(env,"alias.example.invalid","/workspace/login","","POST")).toBeNull();
  expect(canonicalPageUrl({...env,VERCEL_ENV:"preview"},"alias.example.invalid","/workspace/login","","GET")).toBeNull();
 });
 it("shows role-specific unavailable capabilities without granting the underlying route",()=>{
  const actor:StaffIdentity={userId:"finance",active:true,teamId:"team",displayName:"Synthetic",roles:["finance"]};
  expect(workspaceCapabilities(actor,{}).map(m=>[m.path,m.ready])).toEqual([["commercial",false]]);
  expect(workspaceModules(actor,{})).toEqual([]);
  expect(workspaceCapabilities({...actor,active:false},{})).toEqual([]);
 });
 it("accepts enabled private tables only with explicit policy; never accepts broad ACLs",()=>{
   const spec=manifest.tables[0],row={$id:spec.id,enabled:true,rowSecurity:true,$permissions:[],columns:spec.columns.map((c:Record<string,unknown>)=>({...c,status:"available"})),indexes:spec.indexes.map((i:Record<string,unknown>)=>({...i,status:"available"}))};
   expect(()=>inspectManifest({total:1,tables:[row]})).toThrow("Unsafe permissions");
   expect(inspectManifest({total:1,tables:[row]},{enabledPrivateTables:true}).missingTables.length).toBe(manifest.tables.length-1);
   expect(()=>inspectManifest({total:1,tables:[{...row,$permissions:['read("any")']}]},{enabledPrivateTables:true})).toThrow("Unsafe permissions");
   expect(bulkTablePayload("db",spec,true)).toMatchObject({enabled:true,rowSecurity:true,permissions:[]});
 });
});

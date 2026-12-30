import {describe,expect,it} from "vitest";
import {spawnSync} from "node:child_process";
import {bulkTable,verifySnapshot,bucketSpecs,verifyBucket} from "../../scripts/bootstrap-appwrite-project.mjs";
import base from "../../appwrite/schema/001-phase-one.json";

const spec=base.tables[0];
const table=()=>({
  $id:spec.id,name:spec.id,enabled:false,rowSecurity:true,$permissions:[],
  columns:spec.columns.map(c=>({...c,status:"available",array:false,default:null,encrypt:false})),
  indexes:spec.indexes.map(i=>({...i,status:"available",orders:[],lengths:i.columns.map(()=>0)})),
});
describe("empty-project bootstrap provider contract",()=>{
  it("uses the bulk index attributes field and disables client table access",()=>{
    const payload=bulkTable("aec_guild",spec);
    expect(payload).toMatchObject({databaseId:"aec_guild",tableId:spec.id,enabled:false,rowSecurity:true,permissions:[]});
    expect(payload.indexes).toEqual(spec.indexes.map(i=>({key:i.key,type:i.type,attributes:i.columns})));
  });
  it("requires a complete private snapshot, rejecting drift or unready resources",()=>{
    expect(()=>verifySnapshot(table(),spec)).not.toThrow();
    expect(()=>verifySnapshot({...table(),enabled:true},spec)).toThrow("Unsafe permissions");
    expect(()=>verifySnapshot({...table(),$permissions:['read("any")']},spec)).toThrow("Unsafe permissions");
    expect(()=>verifySnapshot({...table(),columns:table().columns.slice(1)},spec)).toThrow("incomplete");
    expect(()=>verifySnapshot({...table(),columns:table().columns.map((c,i)=>i?c:{...c,status:"processing"})},spec)).toThrow("unavailable");
    expect(()=>verifySnapshot({...table(),indexes:table().indexes.map((x,i)=>i?x:{...x,lengths:[8]})},spec)).toThrow("Index prefix");
  });
  it("keeps verification private and future intake/assets disabled with distinct IDs",()=>{
    const env={APPWRITE_STAFF_TEAM_ID:"staff",APPWRITE_VERIFICATION_BUCKET_ID:"evidence",APPWRITE_PRIVATE_INTAKE_BUCKET_ID:"intake",APPWRITE_PUBLIC_ASSETS_BUCKET_ID:"assets"};
    const specs=bucketSpecs(env);
    expect(specs.map(s=>[s.bucketId,s.enabled])).toEqual([["evidence",true],["intake",false],["assets",false]]);
    expect(specs[0]).toMatchObject({fileSecurity:true,maximumFileSize:3145728,allowedFileExtensions:["pdf"],permissions:[],encryption:true,antivirus:true,transformations:false});
    const data={...specs[0],$id:specs[0].bucketId,$permissions:[]};expect(()=>verifyBucket(data,specs[0])).not.toThrow();
    expect(()=>verifyBucket({...data,allowedFileExtensions:["pdf","exe"]},specs[0])).toThrow("drift");
    expect(()=>bucketSpecs({...env,APPWRITE_PRIVATE_INTAKE_BUCKET_ID:"evidence"})).toThrow("distinct");
  });
  it("refuses writes or permission checks without exact project confirmation",()=>{
    const env={...process.env,APPWRITE_PROJECT_ID:"synthetic-project"};
    for(const flags of [["--apply"],["--lockdown-empty-tables"],["--read-denials"],["--verify-contained"],["--apply","--confirm-project=other"]]){
      const r=spawnSync(process.execPath,["scripts/bootstrap-appwrite-project.mjs",...flags],{env,encoding:"utf8"});
      expect(r.status).toBe(1);expect(r.stderr).toContain("Exact project confirmation required");
    }
  },15000);
});

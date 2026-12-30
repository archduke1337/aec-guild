import { randomUUID } from "node:crypto";
import { expect,vi } from "vitest";
import type { TablesDB } from "node-appwrite";
import { executeCommand } from "@/server/recruitment/commands";
import { commandSchema } from "@/domains/recruitment/contracts";
import { stableRowId } from "@/domains/intake/plan";
import type { StaffIdentity } from "@/domains/identity/staff";
import type { getRecruitmentConfig } from "@/config/recruitment-env";
import phase1 from "../../appwrite/schema/001-phase-one.json";
import phase2 from "../../appwrite/schema/002-phase-two.json";
import phase3 from "../../appwrite/schema/003-phase-three.json";
type Row={$id:string;[key:string]:unknown};
type Params={tableId:string;rowId:string;transactionId?:string;permissions?:unknown[];data?:Record<string,unknown>;queries?:string[]};
export const now=Date.parse("2026-12-28T12:00:00Z"),date=new Date(now).toISOString();
export const manager:StaffIdentity={userId:"manager",teamId:"team",roles:["manager"],active:true,displayName:"Synthetic Manager"};
export const recruiter:StaffIdentity={...manager,userId:"recruiter",roles:["recruiter"]};
export const config={AEC_RECRUITMENT_ENABLED:"true",AEC_RECRUITMENT_STAGING_VERIFIED:"true",AEC_RECRUITMENT_HMAC_SECRET:"synthetic-only-secret".repeat(3),AEC_INTRODUCTION_VERIFIED:"true",AEC_INTRODUCTION_NOTICE_VERSION:"test-v1",introductionEnabled:true,APP_BASE_URL:"https://guild.example.invalid"} satisfies NonNullable<ReturnType<typeof getRecruitmentConfig>>;
const manifest=new Map<string,{fields:Set<string>;required:Set<string>}>();
import phase4 from "../../appwrite/schema/004-phase-four.json";
import phase5 from "../../appwrite/schema/005-phase-five.json";
import phase6 from "../../appwrite/schema/006-phase-six.json";
import phase7 from "../../appwrite/schema/007-portals.json";
import phase8 from "../../appwrite/schema/008-portal-recruitment.json";
import phase9 from "../../appwrite/schema/009-account-governance.json";
import phase10 from "../../appwrite/schema/010-commercial.json";
for(const version of [phase1,phase2,phase3,phase4,phase5,phase6,phase7,phase8,phase9,phase10])for(const table of version.tables){
  const spec=manifest.get(table.id)??{fields:new Set<string>(),required:new Set<string>()};
  for(const col of table.columns){spec.fields.add(col.key);if(col.required)spec.required.add(col.key);}
  manifest.set(table.id,spec);
}
export function fixture(){
  const committed=new Map<string,Row>(),txs=new Map<string,{rows:Map<string,Row>;changes:Set<string>;baseline:Map<string,Row>}>();
  const key=(table:string,id:string)=>table+":"+id;
  const set=(table:string,id:string,data:Record<string,unknown>)=>committed.set(key(table,id),{$id:id,$permissions:[],$createdAt:date,...data});
  const get=(table:string,id:string)=>committed.get(key(table,id));
  const grant=(id:string,subjectType:string,purpose:string)=>set("consent_records","grant-"+id,{teamId:"team",subjectType,subjectId:id,purpose,policyVersion:"test",status:"granted",source:"synthetic",grantedAt:date});
  const lead=(id:string,teamId="team",ownerId="recruiter")=>set("employer_leads",id,{teamId,ownerId,revision:1,status:"qualified",companyName:"Synthetic Employer",contactName:"Synthetic",email:"contact@example.invalid",phone:"+910000000001",disciplineId:"bim",roleTitle:"BIM Coordinator",city:"Pune",openings:1,urgency:"flexible"});
  const candidate=(id:string,teamId="team",ownerId="recruiter")=>set("professionals",id,{teamId,ownerId,status:"active",fullName:"Synthetic Candidate",disciplineId:"bim",city:"Pune",experienceMonths:30,availability:"available_now"});
  lead("lead");grant("lead","employer_lead","hiring_request_processing");
  candidate("candidate");grant("candidate","professional","recruitment_processing");
  set("staff_profiles","recruiter",{teamId:"team",authUserId:"recruiter",displayName:"Synthetic Recruiter",active:true,timezone:"Asia/Kolkata"});
  set("staff_profiles","manager",{teamId:"team",authUserId:"manager",displayName:"Synthetic Manager",active:true,timezone:"Asia/Kolkata"});
  const rows=(tx?:string)=>tx?txs.get(tx)!.rows:committed;
  const state={failOn:"",ambiguous:false};
  const tables={
    getRow:vi.fn(async(p:Params)=>{const row=rows(p.transactionId).get(key(p.tableId,p.rowId));if(!row)throw {code:404};return row;}),
    listRows:vi.fn(async(p:Params)=>{
      let found=[...rows(p.transactionId)].filter(([k])=>k.startsWith(p.tableId+":")).map(([,v])=>v);
      let limit=25,offset=0;
      for(const text of p.queries??[]){const q=JSON.parse(text);if(q.method==="equal")found=found.filter(r=>q.values.includes(r[q.attribute]));if(q.method==="limit")limit=q.values[0];if(q.method==="offset")offset=q.values[0];if(q.method==="greaterThan")found=found.filter(r=>String(r[q.attribute])>String(q.values[0]));if(q.method==="lessThanEqual")found=found.filter(r=>Number(r[q.attribute])<=Number(q.values[0]));if(q.method==="greaterThanEqual")found=found.filter(r=>Number(r[q.attribute])>=Number(q.values[0]));}
      return {rows:found.slice(offset,offset+limit),total:found.length};
    }),
    createTransaction:vi.fn(async()=>{const id=randomUUID();txs.set(id,{rows:new Map(committed),changes:new Set(),baseline:new Map(committed)});return {$id:id};}),
    createRow:vi.fn(async(p:Params)=>{
      expect(p.permissions).toEqual([]);if(!p.transactionId)expect(["audit_logs","staff_lifecycle_locks","staff_profiles"]).toContain(p.tableId);
      if(p.tableId===state.failOn)throw Error("provider unavailable");
      const spec=manifest.get(p.tableId)!;expect(spec).toBeTruthy();
      expect(Object.keys(p.data!).every(field=>spec.fields.has(field))).toBe(true);
      expect([...spec.required].every(field=>p.data![field]!==undefined)).toBe(true);
      const k=key(p.tableId,p.rowId),map=rows(p.transactionId);
      if(map.has(k))throw {code:409};
      map.set(k,{$id:p.rowId,$permissions:[],$createdAt:date,...p.data});if(p.transactionId)txs.get(p.transactionId)!.changes.add(k);return map.get(k)!;
    }),
    deleteRow:vi.fn(async(p:Params)=>{expect(p.tableId).toBe("staff_lifecycle_locks");expect(p.transactionId).toBeUndefined();committed.delete(key(p.tableId,p.rowId));return {};}),
    updateRow:vi.fn(async(p:Params)=>{
      expect(p.permissions).toEqual([]);expect(p.transactionId).toBeTruthy();
      const spec=manifest.get(p.tableId)!;expect(Object.keys(p.data!).every(field=>spec.fields.has(field))).toBe(true);
      const k=key(p.tableId,p.rowId),map=rows(p.transactionId);
      if(!map.has(k))throw {code:404};
      map.set(k,{...map.get(k)!,...p.data});txs.get(p.transactionId!)!.changes.add(k);return {};
    }),
    updateTransaction:vi.fn(async(p:{transactionId:string;commit?:boolean;rollback?:boolean})=>{
      const tx=txs.get(p.transactionId)!;
      if(p.commit){for(const k of tx.changes)if(committed.get(k)!==tx.baseline.get(k))throw {code:409};
        for(const k of tx.changes)committed.set(k,tx.rows.get(k)!);
        txs.delete(p.transactionId);if(state.ambiguous)throw Error("lost confirmation");return {status:"committed"};}
      txs.delete(p.transactionId);return {status:"rolledback"};
    })
  };
  const db={databaseId:"db",tables:tables as unknown as TablesDB};
  async function exec(c:Record<string,unknown>,actor=manager,cfg:NonNullable<ReturnType<typeof getRecruitmentConfig>>=config,time=now){
    const parsed=commandSchema.parse({op:randomUUID(),...c});
    return executeCommand(db,actor,cfg,parsed,["recruiter","manager"],time);
  }
  async function mandate(id="lead"){
    expect(await exec({action:"convert_lead",id,revision:1,attested:true})).toEqual({kind:"saved"});
    const req=stableRowId("requirement:"+id);
    expect(await exec({action:"approve_organization",id:req,revision:1,reference:"REVIEW-001",attested:true})).toEqual({kind:"saved"});
    expect(await exec({action:"requirement_stage",id:req,revision:get("hiring_requirements",req)!.revision,target:"approved",reason:"Accepted terms",reference:"AGREEMENT-001"})).toEqual({kind:"saved"});
    expect(await exec({action:"requirement_stage",id:req,revision:get("hiring_requirements",req)!.revision,target:"active",reason:"Activate mandate"})).toEqual({kind:"saved"});
    return req;
  }
  async function shortlist(req:string,id="candidate"){
    expect(await exec({action:"link_candidate",id:req,revision:get("hiring_requirements",req)!.revision,candidateId:id},recruiter)).toEqual({kind:"saved"});
    const sub=stableRowId("submission:"+req+":"+id);
    expect(await exec({action:"submission_stage",id:sub,revision:1,target:"screened",reason:"Completed screen",screening:"Reviewed self-reported skills"},recruiter)).toEqual({kind:"saved"});
    expect(await exec({action:"submission_stage",id:sub,revision:2,target:"shortlisted",reason:"Meets internal criteria"},recruiter)).toEqual({kind:"saved"});
    return sub;
  }
  return {db,committed,txs,tables,state,get,set,grant,lead,candidate,exec,mandate,shortlist};
}

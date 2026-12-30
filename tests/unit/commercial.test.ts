import {describe,it,expect,vi} from "vitest";
import {randomUUID} from "node:crypto";
vi.mock("server-only",()=>({}));
vi.mock("@/server/auth/session",()=>({currentStaff:vi.fn()}));
import {fixture,manager,recruiter,now} from "../helpers/recruitment-fixture";
import {caseId,commercialCommand,parseRupees} from "@/domains/commercial/contracts";
import {getCommercialReadConfig,getCommercialWriteConfig} from "@/config/commercial-env";
import {executeCommercial,readCase,readCommercialEvents,ledgerMatches} from "@/server/commercial/commands";
import type {StaffIdentity} from "@/domains/identity/staff";
import {stableRowId} from "@/domains/intake/plan";

const finance:StaffIdentity={...manager,userId:"finance",roles:["finance"]};
const other={...finance,teamId:"other"};
const clock=()=>now;
const make=(fields:Record<string,unknown>)=>commercialCommand.parse({op:randomUUID(),attested:true,...fields});
async function setup(){
 const f=fixture(),req=await f.mandate(),sub=stableRowId("submission:"+req+":candidate");
 const mandate=f.get("hiring_requirements",req)!;
 f.set("hiring_requirements",req,{...mandate,filledCount:1,status:"filled"});
 f.set("candidate_submissions",sub,{teamId:"team",ownerId:"recruiter",revision:5,requirementId:req,professionalId:"candidate",stage:"hired"});
 const command=make({action:"confirm",id:sub,revision:5,reference:"JOIN-001",agreementRef:"AGREEMENT-001",joiningDate:"2026-12-28",amountPaise:100000});
 const id=caseId("team",sub),invoice=make({action:"invoice",id,revision:1,reference:"INV-001",amountPaise:118000});
 const payment=(revision:number,amountPaise:number,reference="RCPT-001")=>make({action:"payment",id,revision,reference,amountPaise});
 return {...f,sub,id,command,invoice,payment};
}
describe("commercial records",()=>{
 it("parses operator-entered INR as integer paise; denies unsafe formats",()=>{
  expect(parseRupees("123.45")).toBe(12345);expect(parseRupees("0.01")).toBe(1);
  expect(parseRupees("21474836.47")).toBe(2147483647);
  for(const v of ["",0,"0","0.00","-10","1e3","1.234","21474836.48","100,000"," 1",null])expect(parseRupees(v)).toBeNull();
 });
 it("keeps the read/write gates off without explicit verification and approval",()=>{
  expect(getCommercialReadConfig({})).toBeNull();
  expect(getCommercialWriteConfig({AEC_COMMERCIAL_ENABLED:"true"})).toBeNull();
 });
 it("confirms only actual placements, exact accepted terms and manager",async()=>{
  const f=await setup();
  for(const actor of [finance,recruiter,{...manager,teamId:"other"},{...manager,active:false}])expect((await executeCommercial(f.db,actor,f.command,clock)).kind).toBe("denied");
  expect((await executeCommercial(f.db,manager,make({...f.command,agreementRef:"OTHER-123"}),clock)).kind).toBe("blocked");
  expect((await executeCommercial(f.db,manager,make({...f.command,joiningDate:"2026-12-29"}),clock)).kind).toBe("invalid");
  expect(await executeCommercial(f.db,manager,f.command,clock)).toEqual({kind:"saved",id:f.id});
  expect(await executeCommercial(f.db,manager,f.command,clock)).toEqual({kind:"replayed",id:f.id});
  expect((await executeCommercial(f.db,manager,make({...f.command,amountPaise:1}),clock)).kind).toBe("conflict");
  expect(await readCase(f.db,"other",f.id)).toBeNull();
 });
 it("independently records invoice and exact partial and full receipts",async()=>{
  const f=await setup();
  expect((await executeCommercial(f.db,manager,f.command,clock)).kind).toBe("saved");
  expect((await executeCommercial(f.db,manager,f.invoice,clock)).kind).toBe("denied");
  expect((await executeCommercial(f.db,{...manager,roles:["manager","finance"]},f.invoice,clock)).kind).toBe("blocked");
  expect((await executeCommercial(f.db,other,f.invoice,clock)).kind).toBe("denied");
  expect((await executeCommercial(f.db,finance,f.invoice,clock)).kind).toBe("saved");
  expect((await executeCommercial(f.db,finance,f.invoice,clock)).kind).toBe("replayed");
  expect((await executeCommercial(f.db,finance,f.payment(1,30000),clock)).kind).toBe("conflict");
  expect((await executeCommercial(f.db,finance,f.payment(2,118001),clock)).kind).toBe("invalid");
  const partial=f.payment(2,30000);
  expect((await executeCommercial(f.db,finance,partial,clock)).kind).toBe("saved");
  expect((await executeCommercial(f.db,finance,partial,clock)).kind).toBe("replayed");
  expect((await executeCommercial(f.db,finance,f.payment(3,88000,"rcpt-001"),clock)).kind).toBe("conflict");
  expect((await executeCommercial(f.db,finance,f.payment(3,88000,"RCPT-002"),clock)).kind).toBe("saved");
  const row=await readCase(f.db,"team",f.id);
  expect(row).toMatchObject({revision:4,status:"paid",paidPaise:118000});
  expect(ledgerMatches(row!,await readCommercialEvents(f.db,"team",f.id))).toBe(true);
  expect((await executeCommercial(f.db,finance,f.payment(4,1,"RCPT-003"),clock)).kind).toBe("blocked");
 });
 it("rolls back failed audit and reconciles an ambiguous commit",async()=>{
  const f=await setup();f.state.failOn="audit_logs";
  expect((await executeCommercial(f.db,manager,f.command,clock)).kind).toBe("unconfirmed");
  expect(await readCase(f.db,"team",f.id)).toBeNull();
  f.state.failOn="";f.state.ambiguous=true;
  expect((await executeCommercial(f.db,manager,f.command,clock)).kind).toBe("replayed");
  expect(await readCase(f.db,"team",f.id)).toMatchObject({revision:1});
 });
 it("prevents concurrent receipt double counting and fails closed on corrupt history",async()=>{
  const f=await setup();await executeCommercial(f.db,manager,f.command,clock);await executeCommercial(f.db,finance,f.invoice,clock);
  const outcome=await Promise.all([f.payment(2,70000,"RCPT-A"),f.payment(2,70000,"RCPT-B")].map(c=>executeCommercial(f.db,finance,c,clock)));
  expect(outcome.map(r=>r.kind).sort()).toEqual(["conflict","saved"]);
  const row=(await readCase(f.db,"team",f.id))!;expect(row.paidPaise).toBe(70000);
  f.set("commercial_cases",f.id,{...row,paidPaise:70001});
  expect((await executeCommercial(f.db,finance,f.payment(3,1,"RCPT-C"),clock)).kind).toBe("blocked");
 });
});

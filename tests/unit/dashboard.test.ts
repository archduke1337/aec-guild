import {describe,it,expect,vi} from "vitest";
import {collectDashboard} from "@/server/dashboard/collect";
describe("role scoped dashboard previews",()=>{
 it("never queries disabled or absent modules",async()=>{
  const finance=vi.fn(),jobs=vi.fn();
  expect(await collectDashboard([{path:"jobs",ready:false}],{jobs,commercial:finance})).toEqual({});
  expect(jobs).not.toHaveBeenCalled();expect(finance).not.toHaveBeenCalled();
 });
 it("bounds previews and separates empty from failed without leaking errors",async()=>{
  const rows=Array.from({length:8},(_,i)=>({id:String(i),label:"Synthetic",status:"new",href:"/workspace/leads/"+i}));
  const result=await collectDashboard([{path:"leads",ready:true},{path:"staff",ready:true},{path:"jobs",ready:true},{path:"verification",ready:true}],{leads:async()=>rows,staff:async()=>[],jobs:async()=>{throw Error("private provider data");},verification:async()=>null});
  expect(result.leads.items).toHaveLength(5);expect(result.staff).toEqual({state:"ready",items:[]});
  expect(result.jobs).toEqual({state:"unavailable",items:[]});expect(result.verification.state).toBe("unavailable");
  expect(JSON.stringify(result)).not.toContain("private provider data");
 });
});

import { beforeEach,describe,expect,it,vi } from "vitest";
const mocks=vi.hoisted(()=>({session:vi.fn(),list:vi.fn(),get:vi.fn(),audit:vi.fn(),consents:vi.fn(),members:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/server/auth/session",()=>({currentStaff:mocks.session}));
vi.mock("@/server/appwrite/clients",()=>({createRuntimeClient:()=>({databaseId:"db",tables:{listRows:mocks.list,getRow:mocks.get},teams:{listMemberships:mocks.members}})}));
vi.mock("@/server/auth/resolve",()=>({providerCode:(e:{code:number})=>e.code}));
vi.mock("@/server/governance/consent-store",()=>({activeConsentSubjects:mocks.consents}));
vi.mock("@/server/security/audit",()=>({audit:mocks.audit}));
import { listLeads,getLead } from "@/server/repositories/leads";
import { listStaffProfiles } from "@/server/repositories/staff";

const actor={userId:"staff-a",teamId:"team-a",active:true,roles:["recruiter"],displayName:"Synthetic Staff"};
const lead={$id:"lead-a",teamId:"team-a",ownerId:"staff-a",companyName:"Synthetic Company",roleTitle:"BIM role",city:"Pune",status:"new",$createdAt:"2026-12-28T00:00:00Z",contactName:"Synthetic Contact",email:"contact@example.invalid",phone:"1234567890",openings:1,urgency:"flexible"};
beforeEach(()=>{
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({status:"authenticated",actor});
  mocks.audit.mockResolvedValue(undefined);
  mocks.members.mockResolvedValue({total:0,memberships:[]});
  mocks.consents.mockImplementation(async(_team:string,_type:string,_purpose:string,ids:string[])=>new Set(ids));
});
describe("scoped live repository boundary",()=>{
  it("denies anonymous or unauthorized roles before privileged queries",async()=>{
    mocks.session.mockResolvedValue({status:"anonymous"});
    expect(await listLeads()).toEqual({kind:"denied"});
    expect(await getLead("lead-a")).toBeNull();
    expect(await listStaffProfiles()).toBeNull();
    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.get).not.toHaveBeenCalled();
    mocks.session.mockResolvedValue({status:"authenticated",actor:{...actor,roles:["owner"]}});
    expect(await listLeads()).toEqual({kind:"denied"});
  });
  it("constrains queries by team and owner, defensively filters results, omits contact fields",async()=>{
    mocks.list.mockResolvedValue({rows:[lead,{...lead,$id:"lead-b",ownerId:"other"},{...lead,$id:"lead-c",teamId:"other"}]});
    const result=await listLeads(1);
    expect(result.kind).toBe("allowed");
    if(result.kind!=="allowed")throw Error("Unexpected denial");
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).not.toHaveProperty("email");
    expect(result.rows[0]).not.toHaveProperty("ownerId");
    const queries=mocks.list.mock.calls[0][0].queries.join(" ");
    expect(queries).toContain("teamId");
    expect(queries).toContain("team-a");
    expect(queries).toContain("ownerId");
    expect(queries).toContain("staff-a");
    expect(mocks.audit).toHaveBeenCalled();
  });
  it("conceals cross-scope direct ID and checks actual row identity before disclosure",async()=>{
    mocks.get.mockResolvedValue({...lead,ownerId:"other"});
    expect(await getLead("lead-a")).toBeNull();
    mocks.get.mockResolvedValue({...lead,teamId:"other"});
    expect(await getLead("lead-a")).toBeNull();
    mocks.get.mockResolvedValue({...lead,$id:"unexpected"});
    expect(await getLead("lead-a")).toBeNull();
    expect(mocks.audit).not.toHaveBeenCalled();
    mocks.get.mockResolvedValue(lead);
    expect((await getLead("lead-a"))?.email).toBe("contact@example.invalid");
    expect(mocks.audit).toHaveBeenCalled();
  });
  it("does not expose lead after consent withdrawal or absent grant",async()=>{
    mocks.consents.mockResolvedValue(new Set());
    mocks.get.mockResolvedValue(lead);
    mocks.list.mockResolvedValue({rows:[lead]});
    expect(await getLead("lead-a")).toBeNull();
    expect(await listLeads()).toMatchObject({kind:"allowed",rows:[]});
  });
  it("fails closed if audit cannot persist on sensitive read",async()=>{
    mocks.get.mockResolvedValue(lead);
    mocks.audit.mockRejectedValue(new Error("audit unavailable"));
    await expect(getLead("lead-a")).rejects.toThrow("audit unavailable");
  });
  it("pages staff without accepting a cursor from a different team",async()=>{
    mocks.session.mockResolvedValue({status:"authenticated",actor:{...actor,roles:["owner"]}});
    const rows=Array.from({length:26},(_,i)=>({$id:"staff-"+i,authUserId:"staff-"+i,teamId:"team-a",displayName:"Synthetic",active:true,timezone:"Asia/Kolkata"}));
    mocks.list.mockResolvedValue({rows});
    const first=await listStaffProfiles();
    expect(first?.profiles).toHaveLength(25);expect(first?.nextCursor).toBe("staff-24");
    mocks.get.mockResolvedValue({...rows[24],teamId:"other"});
    expect(await listStaffProfiles("staff-24")).toBeNull();
    mocks.get.mockResolvedValue(rows[24]);mocks.list.mockResolvedValue({rows:rows.slice(25)});
    expect((await listStaffProfiles("staff-24"))?.profiles[0].id).toBe("staff-25");
    expect(mocks.list.mock.lastCall?.[0].queries.join(" ")).toContain("cursorAfter");
  });
  it("allows owner-only directory, restricts to their team, does not pretend role is profile-derived",async()=>{
    expect(await listStaffProfiles()).toBeNull();
    mocks.session.mockResolvedValue({status:"authenticated",actor:{...actor,roles:["owner"]}});
    const row={$id:"staff-a",authUserId:"staff-a",teamId:"team-a",displayName:"Synthetic Staff",active:true,timezone:"Asia/Kolkata",roles:["owner"]};
    mocks.list.mockResolvedValue({rows:[row,{...row,$id:"staff-b",authUserId:"staff-b",teamId:"team-b"}]});
    const result=await listStaffProfiles();
    expect(result?.profiles).toHaveLength(1);
    expect(result?.profiles[0]?.roles).toBeNull();
    mocks.members.mockResolvedValue({total:1,memberships:[{$id:"membership-a",teamId:"team-a",userId:"staff-a",confirm:true,roles:["recruiter"]}]});
    expect((await listStaffProfiles())?.profiles[0]?.roles).toEqual(["recruiter"]);
  });
});

import { vi,describe,it,beforeEach,afterEach,expect } from "vitest";
const mocks=vi.hoisted(()=>({account:vi.fn(),memberships:vi.fn(),profile:vi.fn(),getSession:vi.fn(),deleteSession:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/server/appwrite/clients",()=>({
  createSessionClient:()=>({account:{get:mocks.account,getSession:mocks.getSession,deleteSession:mocks.deleteSession},teams:{listMemberships:mocks.memberships}}),
  createRuntimeClient:()=>({databaseId:"db",tables:{getRow:mocks.profile}}),
}));
import { resolveStaff,MfaRequired,revokeSession } from "@/server/auth/resolve";
const env={APPWRITE_AUTH_ENABLED:"true",APPWRITE_ENDPOINT:"https://cloud.example.invalid/v1",APPWRITE_PROJECT_ID:"test",APPWRITE_DATABASE_ID:"test",APPWRITE_STAFF_TEAM_ID:"guild",APPWRITE_RUNTIME_API_KEY:"runtime-key",APPWRITE_AUTH_API_KEY:"session-key",APPWRITE_LOGIN_RATE_SECRET:"x".repeat(32),APP_BASE_URL:"https://guild.example.invalid"};
beforeEach(()=>{
  vi.resetAllMocks();
  for(const [key,value] of Object.entries(env))vi.stubEnv(key,value);
  mocks.account.mockResolvedValue({$id:"staff-a",status:true,emailVerification:true});
  mocks.memberships.mockResolvedValue({total:1,memberships:[{userId:"staff-a",teamId:"guild",confirm:true,roles:["recruiter"]}]});
  mocks.getSession.mockResolvedValue({userId:"staff-a",$createdAt:new Date(Date.now()-1000).toISOString(),expire:new Date(Date.now()+3600000).toISOString()});
  mocks.profile.mockResolvedValue({$id:"staff-a",authUserId:"staff-a",teamId:"guild",displayName:"Synthetic Staff",active:true,timezone:"Asia/Kolkata"});
});
afterEach(()=>vi.unstubAllEnvs());
describe("authoritative session and revocation",()=>{
  it("resolves account and team from session and reads the matching profile, denies on membership removal",async()=>{
    expect((await resolveStaff("synthetic","guild"))?.roles).toEqual(["recruiter"]);
    expect(mocks.profile).toHaveBeenCalledWith({databaseId:"db",tableId:"staff_profiles",rowId:"staff-a"});
    mocks.memberships.mockResolvedValue({total:1,memberships:[]});
    expect(await resolveStaff("synthetic","guild")).toBeNull();
    expect(mocks.profile).toHaveBeenCalledTimes(1);
  });
  it("distinguishes MFA requirement from ordinary session denial and never reaches data",async()=>{
    mocks.account.mockRejectedValue({code:401,type:"user_more_factors_required"});
    await expect(resolveStaff("synthetic","guild")).rejects.toBeInstanceOf(MfaRequired);
    expect(mocks.profile).not.toHaveBeenCalled();
    mocks.account.mockRejectedValue({code:401,type:"user_unauthorized"});
    expect(await resolveStaff("synthetic","guild")).toBeNull();
  });
  it("requires actual MFA session factors when mandatory, not enrollment or client claim",async()=>{
    vi.stubEnv("APPWRITE_REQUIRE_MFA","true");
    mocks.getSession.mockResolvedValue({userId:"staff-a",$createdAt:new Date(Date.now()-1000).toISOString(),expire:new Date(Date.now()+3600000).toISOString(),factors:["password"],mfaUpdatedAt:""});
    expect(await resolveStaff("synthetic","guild")).toBeNull();
    mocks.getSession.mockResolvedValue({userId:"staff-a",$createdAt:new Date(Date.now()-1000).toISOString(),expire:new Date(Date.now()+3600000).toISOString(),factors:["password","totp"],mfaUpdatedAt:new Date().toISOString()});
    expect(await resolveStaff("synthetic","guild")).not.toBeNull();
  });
  it("does not mark an actual provider outage or MFA barrier as successful logout",async()=>{
    mocks.deleteSession.mockRejectedValue({code:503});
    await expect(revokeSession("synthetic")).rejects.toEqual({code:503});
    mocks.deleteSession.mockRejectedValue({code:401,type:"user_more_factors_required"});
    await expect(revokeSession("synthetic")).rejects.toMatchObject({code:401});
    mocks.deleteSession.mockRejectedValue({code:404});
    await expect(revokeSession("synthetic")).resolves.toBeUndefined();
  });
});

it("rejects replay of an over-age provider session, mismatched UID and truncated membership",async()=>{
  mocks.getSession.mockResolvedValue({userId:"staff-a",$createdAt:new Date(Date.now()-9*3600000).toISOString(),expire:new Date(Date.now()+3600000).toISOString()});
  expect(await resolveStaff("synthetic","guild")).toBeNull();
  mocks.getSession.mockResolvedValue({userId:"other",$createdAt:new Date(Date.now()-1000).toISOString(),expire:new Date(Date.now()+3600000).toISOString()});
  expect(await resolveStaff("synthetic","guild")).toBeNull();
  mocks.getSession.mockResolvedValue({userId:"staff-a",$createdAt:new Date(Date.now()-1000).toISOString(),expire:new Date(Date.now()+3600000).toISOString()});
  mocks.memberships.mockResolvedValue({total:3,memberships:[{userId:"staff-a",teamId:"guild",confirm:true,roles:["manager"]}]});
  expect(await resolveStaff("synthetic","guild")).toBeNull();
  expect(mocks.profile).not.toHaveBeenCalled();
});

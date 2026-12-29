import { beforeEach,afterEach,describe,expect,it,vi } from "vitest";
import { NextRequest } from "next/server";
const mocks=vi.hoisted(()=>({
  createSession:vi.fn(),resolveStaff:vi.fn(),revokeSession:vi.fn(),allowLogin:vi.fn(),audit:vi.fn(),
  listFactors:vi.fn(),createChallenge:vi.fn(),updateChallenge:vi.fn(),getSession:vi.fn(),
  MfaRequired:class extends Error {},
}));
vi.mock("server-only",()=>({}));
vi.mock("@/server/appwrite/clients",()=>({
  createAuthClient:()=>({createEmailPasswordSession:mocks.createSession}),
  createSessionClient:()=>({account:{listMFAFactors:mocks.listFactors,createMFAChallenge:mocks.createChallenge,updateMFAChallenge:mocks.updateChallenge,getSession:mocks.getSession}}),
}));
vi.mock("@/server/auth/resolve",()=>({resolveStaff:mocks.resolveStaff,revokeSession:mocks.revokeSession,MfaRequired:mocks.MfaRequired}));
vi.mock("@/server/security/login-limiter",()=>({allowLogin:mocks.allowLogin}));
vi.mock("@/server/security/audit",()=>({audit:mocks.audit}));
import { POST as login } from "@/app/api/v1/auth/login/route";
import { POST as logout } from "@/app/api/v1/auth/logout/route";
import { POST as mfa } from "@/app/api/v1/auth/mfa/route";

const origin="https://guild.example.invalid";
const actor={userId:"staff-a",teamId:"guild",roles:["recruiter"],active:true,displayName:"Synthetic Staff"};
const env={APPWRITE_AUTH_ENABLED:"true",APPWRITE_ENDPOINT:"https://cloud.example.invalid/v1",APPWRITE_PROJECT_ID:"test",APPWRITE_DATABASE_ID:"test",APPWRITE_STAFF_TEAM_ID:"guild",APPWRITE_RUNTIME_API_KEY:"runtime-key",APPWRITE_AUTH_API_KEY:"session-key",APPWRITE_LOGIN_RATE_SECRET:"x".repeat(32),APP_BASE_URL:origin};
const body="email=staff%40example.invalid&password=test-pass";
const request=(path:string,fields=body,requestOrigin=origin,cookie="")=>new NextRequest(origin+path,{method:"POST",headers:{"origin":requestOrigin,"content-type":"application/x-www-form-urlencoded",...(cookie?{cookie}:{})},body:fields});
beforeEach(()=>{
  vi.resetAllMocks();
  for(const [key,value] of Object.entries(env))vi.stubEnv(key,value);
  mocks.allowLogin.mockResolvedValue(true);
  mocks.createSession.mockResolvedValue({secret:"synthetic-session",$createdAt:new Date(Date.now()-1000).toISOString(),expire:new Date(Date.now()+3600000).toISOString()});
  mocks.resolveStaff.mockResolvedValue(actor);
  mocks.audit.mockResolvedValue(undefined);
  mocks.revokeSession.mockResolvedValue(undefined);
  mocks.listFactors.mockResolvedValue({totp:true,recoveryCode:true,email:false,phone:false});
  mocks.createChallenge.mockResolvedValue({$id:"challenge-id"});
  mocks.updateChallenge.mockResolvedValue({});
  mocks.getSession.mockResolvedValue({$createdAt:new Date(Date.now()-1000).toISOString(),expire:new Date(Date.now()+3600000).toISOString()});
});
afterEach(()=>vi.unstubAllEnvs());
describe("actual SSR login handler, mocked provider only",()=>{
  it("rejects disabled config and cross-site requests before trying the provider",async()=>{
    expect((await login(request("/api/v1/auth/login",body,"https://evil.example.invalid"))).status).toBe(403);
    expect(mocks.createSession).not.toHaveBeenCalled();
    vi.stubEnv("APPWRITE_AUTH_ENABLED","false");
    expect((await login(request("/api/v1/auth/login"))).status).toBe(503);
    expect(mocks.createSession).not.toHaveBeenCalled();
  });
  it("denies duplicate fields and over quota before credentials are forwarded",async()=>{
    const invalid=await login(request("/api/v1/auth/login",body+"&email=other%40example.invalid"));
    expect(invalid.headers.get("location")).toContain("notice=invalid");
    mocks.allowLogin.mockResolvedValue(false);
    const limited=await login(request("/api/v1/auth/login"));
    expect(limited.headers.get("location")).toContain("notice=limited");
    expect(mocks.createSession).not.toHaveBeenCalled();
  });
  it("only issues HttpOnly host cookie after verified staff and audit",async()=>{
    const res=await login(request("/api/v1/auth/login"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(origin+"/workspace");
    expect(res.cookies.get("__Host-aec_staff")).toMatchObject({value:"synthetic-session",secure:true,httpOnly:true,sameSite:"strict",path:"/"});
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(mocks.resolveStaff).toHaveBeenCalledWith("synthetic-session","guild");
    expect(mocks.audit).toHaveBeenCalled();
  });
  it("rejects non-staff and failed audit, revokes any issued provider session",async()=>{
    mocks.resolveStaff.mockResolvedValue(null);
    const res=await login(request("/api/v1/auth/login"));
    expect(res.headers.get("location")).toContain("notice=failed");
    expect(res.cookies.get("__Host-aec_staff")).toBeUndefined();
    expect(mocks.revokeSession).toHaveBeenCalledWith("synthetic-session");
    mocks.resolveStaff.mockResolvedValue(actor);
    mocks.audit.mockRejectedValue(new Error("unavailable"));
    expect((await login(request("/api/v1/auth/login"))).cookies.get("__Host-aec_staff")).toBeUndefined();
  });
  it("MFA requirement creates only a short-lived pending session, never a staff cookie",async()=>{
    mocks.resolveStaff.mockRejectedValue(new mocks.MfaRequired());
    const res=await login(request("/api/v1/auth/login"));
    expect(res.headers.get("location")).toBe(origin+"/workspace/mfa");
    expect(res.cookies.get("__Host-aec_mfa")?.value).toBe("synthetic-session");
    expect(res.cookies.get("__Host-aec_staff")?.value).toBe("");
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});
describe("MFA and logout handlers",()=>{
  it("requires pending cookie, same origin and challenge before promotion",async()=>{
    const missing=await mfa(request("/api/v1/auth/mfa","step=verify&otp=123456"));
    expect(missing.headers.get("location")).toBe(origin+"/workspace/login");
    const pending="__Host-aec_mfa=synthetic-session";
    const start=await mfa(request("/api/v1/auth/mfa","step=start&factor=totp",origin,pending));
    expect(start.cookies.get("__Host-aec_challenge")?.value).toBe("challenge-id");
    const result=await mfa(request("/api/v1/auth/mfa","step=verify&otp=123456",origin,pending+"; __Host-aec_challenge=challenge-id"));
    expect(mocks.updateChallenge).toHaveBeenCalledWith({challengeId:"challenge-id",otp:"123456"});
    expect(mocks.resolveStaff).toHaveBeenCalled();
    expect(result.cookies.get("__Host-aec_staff")?.value).toBe("synthetic-session");
    expect(result.cookies.get("__Host-aec_mfa")?.value).toBe("");
  });
  it("does not promote after challenged account fails staff policy",async()=>{
    mocks.resolveStaff.mockResolvedValue(null);
    const result=await mfa(request("/api/v1/auth/mfa","step=verify&otp=123456",origin,"__Host-aec_mfa=synthetic-session; __Host-aec_challenge=challenge-id"));
    expect(result.cookies.get("__Host-aec_staff")).toBeUndefined();
    expect(mocks.revokeSession).toHaveBeenCalled();
  });
  it("revokes only current session, clears local cookie even if provider unavailable",async()=>{
    const req=request("/api/v1/auth/logout","",origin,"__Host-aec_staff=synthetic-session");
    const res=await logout(req);
    expect(mocks.revokeSession).toHaveBeenCalledWith("synthetic-session");
    expect(res.cookies.get("__Host-aec_staff")?.maxAge).toBe(0);
    mocks.revokeSession.mockRejectedValue(new Error("outage"));
    const failed=await logout(request("/api/v1/auth/logout","",origin,"__Host-aec_staff=synthetic-session"));
    expect(failed.headers.get("location")).toContain("logout-local");
    expect(failed.cookies.get("__Host-aec_staff")?.maxAge).toBe(0);
  });
});

it("refuses production auth when MFA is not enforced, and compressed auth forms",async()=>{
  vi.stubEnv("VERCEL","1");vi.stubEnv("VERCEL_ENV","production");
  expect((await login(request("/api/v1/auth/login"))).status).toBe(503);
  vi.stubEnv("VERCEL","0");vi.stubEnv("VERCEL_ENV","");vi.stubEnv("NODE_ENV","production");
  expect((await login(request("/api/v1/auth/login"))).status).toBe(503);
  vi.stubEnv("APPWRITE_REQUIRE_MFA","true");
  const req=new NextRequest(origin+"/api/v1/auth/login",{method:"POST",headers:{origin,"content-type":"application/x-www-form-urlencoded","content-encoding":"gzip"},body});
  expect((await login(req)).headers.get("location")).toContain("notice=invalid");
  expect(mocks.createSession).not.toHaveBeenCalled();
});


it("denies duplicate MFA parameters before creating provider challenge",async()=>{
  const res=await mfa(request("/api/v1/auth/mfa","step=start&factor=totp&factor=recoverycode",origin,"__Host-aec_mfa=synthetic-session"));
  expect(res.headers.get("location")).toContain("notice=failed");
  expect(mocks.createChallenge).not.toHaveBeenCalled();
});

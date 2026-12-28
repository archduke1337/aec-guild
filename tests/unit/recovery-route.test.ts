import { vi,it,describe,beforeEach,afterEach,expect } from "vitest";
import { NextRequest } from "next/server";
const mocks=vi.hoisted(()=>({create:vi.fn(),update:vi.fn(),limit:vi.fn(),revoke:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("node-appwrite",async importOriginal=>{
  const actual=await importOriginal<typeof import("node-appwrite")>();
  return {...actual,Account:class {createRecoveryOTP=mocks.create;updateRecoveryOTP=mocks.update;}};
});
vi.mock("@/server/security/login-limiter",()=>({allowLogin:mocks.limit}));
vi.mock("@/server/auth/resolve",()=>({revokeSession:mocks.revoke}));
import { POST } from "@/app/api/v1/auth/recovery/route";
import { openRecoveryToken } from "@/server/auth/recovery-token";
const origin="https://guild.example.invalid",secret="x".repeat(32);
const env={APPWRITE_AUTH_ENABLED:"true",APPWRITE_RECOVERY_ENABLED:"true",APPWRITE_ENDPOINT:"https://cloud.example.invalid/v1",APPWRITE_PROJECT_ID:"test",APPWRITE_DATABASE_ID:"test",APPWRITE_STAFF_TEAM_ID:"guild",APPWRITE_RUNTIME_API_KEY:"runtime-key",APPWRITE_AUTH_API_KEY:"session-key",APPWRITE_LOGIN_RATE_SECRET:secret,APP_BASE_URL:origin};
const request=(body:string,cookie="",from=origin)=>new NextRequest(origin+"/api/v1/auth/recovery",{method:"POST",headers:{origin:from,"content-type":"application/x-www-form-urlencoded",...(cookie?{cookie}:{})},body});
beforeEach(()=>{
  vi.resetAllMocks();
  for(const [key,value] of Object.entries(env))vi.stubEnv(key,value);
  mocks.limit.mockResolvedValue(true);
  mocks.create.mockResolvedValue({$id:"provider-token"});
  mocks.update.mockResolvedValue({});
});
afterEach(()=>vi.unstubAllEnvs());
describe("recovery endpoint",()=>{
  it("keeps recovery opt-in and rejects cross-origin POST",async()=>{
    expect((await POST(request("step=request&email=test%40example.invalid","","https://attacker.example.invalid"))).status).toBe(403);
    vi.stubEnv("APPWRITE_RECOVERY_ENABLED","false");
    expect((await POST(request("step=request&email=test%40example.invalid"))).status).toBe(503);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("returns identical visible redirect and encrypted cookie length for unknown accounts",async()=>{
    const good=await POST(request("step=request&email=test%40example.invalid"));
    const a=good.cookies.get("__Host-aec_recovery")!;
    expect(openRecoveryToken(a.value,secret)).toBe("provider-token");
    mocks.create.mockRejectedValue({code:404});
    const bad=await POST(request("step=request&email=unknown%40example.invalid"));
    const b=bad.cookies.get("__Host-aec_recovery")!;
    expect(good.headers.get("location")).toBe(bad.headers.get("location"));
    expect(a.value.length).toBe(b.value.length);
    expect(b.value).not.toContain("provider-token");
    expect(b.httpOnly).toBe(true);
  });
  it("uses only protected token and valid code/password, clears cookie on reset",async()=>{
    const good=await POST(request("step=request&email=test%40example.invalid"));
    const token=good.cookies.get("__Host-aec_recovery")!.value;
    const body="step=reset&code=123456&password=synthetic-long-pass&confirm=synthetic-long-pass";
    expect((await POST(request(body,"__Host-aec_recovery=fake"))).headers.get("location")).toContain("notice=failed");
    expect(mocks.update).not.toHaveBeenCalled();
    const result=await POST(request(body,"__Host-aec_recovery="+token));
    expect(mocks.update).toHaveBeenCalledWith({tokenId:"provider-token",secret:"123456",password:"synthetic-long-pass"});
    expect(result.headers.get("location")).toContain("notice=recovered");
    expect(result.cookies.get("__Host-aec_recovery")?.maxAge).toBe(0);
  });
});

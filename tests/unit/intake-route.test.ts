import { vi,beforeEach,afterEach,describe,it,expect } from "vitest";
const mocks=vi.hoisted(()=>({verify:vi.fn(),rate:vi.fn(),submit:vi.fn(),store:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/server/security/turnstile",()=>({verifyTurnstile:mocks.verify}));
vi.mock("@/server/security/login-limiter",()=>({allowLogin:mocks.rate}));
vi.mock("@/server/intake/appwrite-store",()=>({createIntakeStore:mocks.store}));
vi.mock("@/server/intake/submit",()=>({submitIntake:mocks.submit}));
import { POST } from "@/app/api/v1/intake/[kind]/route";
const origin="https://guild.example.invalid";
const env={APPWRITE_ENDPOINT:"https://appwrite.example.invalid/v1",APPWRITE_PROJECT_ID:"dev",APPWRITE_DATABASE_ID:"db",APPWRITE_STAFF_TEAM_ID:"team",APPWRITE_RUNTIME_API_KEY:"synthetic-runtime",APPWRITE_AUTH_ENABLED:"true",APPWRITE_AUTH_API_KEY:"synthetic-auth",APPWRITE_LOGIN_RATE_SECRET:"l".repeat(32),APP_BASE_URL:origin,AEC_INTAKE_ENABLED:"true",AEC_INTAKE_STAGING_VERIFIED:"true",AEC_CONSENT_APPROVED:"true",AEC_OUTBOX_VERIFIED:"true",AEC_CONSENT_POLICY_VERSION:"v1",AEC_CONSENT_POLICY_URL:origin+"/privacy",AEC_INTAKE_HMAC_SECRET:"s".repeat(32),TURNSTILE_SITE_KEY:"synthetic-site",TURNSTILE_SECRET_KEY:"synthetic-key"};
const payload={fullName:"Synthetic Candidate",email:"synthetic@example.invalid",phone:"+919999999999",city:"Pune",discipline:"bim",experienceMonths:12,availability:"available_now",consent:true,policyVersion:"v1",idempotencyKey:"302254dc-dfa5-4256-9e20-1ba26a7f8fab"};
const request=(p:unknown=payload,from=origin,kind="professional",token="synthetic-token")=>POST(new Request(origin+"/api/v1/intake/"+kind,{method:"POST",headers:{origin:from,"content-type":"application/json"},body:JSON.stringify({payload:p,challengeToken:token})}),{params:Promise.resolve({kind})});
beforeEach(()=>{vi.resetAllMocks();for(const [key,value]of Object.entries(env))vi.stubEnv(key,value);mocks.verify.mockResolvedValue(true);mocks.rate.mockResolvedValue(true);mocks.submit.mockResolvedValue({kind:"created",receipt:{reference:"AG-302254dc-dfa5-4256-9e20-1ba26a7f8fab"}});});
afterEach(()=>vi.unstubAllEnvs());
describe("intake route boundary",()=>{
  it("disabled and cross-origin traffic never reaches database",async()=>{
    expect((await request(payload,"https://alien.example.invalid")).status).toBe(403);
    vi.stubEnv("AEC_INTAKE_ENABLED","false");expect((await request()).status).toBe(503);
    expect(mocks.verify).not.toHaveBeenCalled();expect(mocks.store).not.toHaveBeenCalled();
  });
  it("rejects injection, missing consent, stale consent version and unsupported kind",async()=>{
    expect((await request({...payload,ownerId:"fake"})).status).toBe(400);
    expect((await request({...payload,consent:false})).status).toBe(400);
    expect((await request({...payload,policyVersion:"old"})).status).toBe(409);
    expect((await request(payload,origin,"anything")).status).toBe(404);
    expect(mocks.submit).not.toHaveBeenCalled();
  });
  it("fails closed on CAPTCHA, limit and provider errors",async()=>{
    mocks.verify.mockResolvedValue(false);expect((await request()).status).toBe(403);
    mocks.verify.mockResolvedValue(true);mocks.rate.mockResolvedValue(false);expect((await request()).status).toBe(429);
    mocks.rate.mockResolvedValue(true);mocks.submit.mockRejectedValue(new Error("raw provider secret"));
    const failed=await request();expect(failed.status).toBe(503);expect(await failed.text()).not.toContain("raw provider secret");
  });
  it("acks committed reference only, replay 200, conflict without data",async()=>{
    const created=await request();expect(created.status).toBe(201);expect(created.headers.get("cache-control")).toContain("no-store");
    expect(await created.json()).toEqual({ok:true,referenceId:"AG-302254dc-dfa5-4256-9e20-1ba26a7f8fab"});
    mocks.submit.mockResolvedValue({kind:"replayed",receipt:{reference:"AG-302254dc-dfa5-4256-9e20-1ba26a7f8fab"}});expect((await request()).status).toBe(200);
    mocks.submit.mockResolvedValue({kind:"conflict"});const res=await request();expect(res.status).toBe(409);expect(await res.text()).not.toContain(payload.email);
  });
});

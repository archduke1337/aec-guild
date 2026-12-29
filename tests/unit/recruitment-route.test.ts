import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";
const mock=vi.hoisted(()=>vi.fn());
vi.mock("server-only",()=>({}));
vi.mock("@/server/recruitment/commands",()=>({runCommand:mock}));
import { POST } from "@/app/api/v1/staff/recruitment/route";
const origin="https://guild.example.invalid";
const env={APPWRITE_ENDPOINT:"https://appwrite.example.invalid/v1",APPWRITE_PROJECT_ID:"test",APPWRITE_DATABASE_ID:"test-db",APPWRITE_STAFF_TEAM_ID:"team",APPWRITE_RUNTIME_API_KEY:"synthetic-runtime",APPWRITE_AUTH_API_KEY:"synthetic-auth",APPWRITE_LOGIN_RATE_SECRET:"a".repeat(32),APPWRITE_AUTH_ENABLED:"true",APP_BASE_URL:origin,AEC_RECRUITMENT_ENABLED:"true",AEC_RECRUITMENT_STAGING_VERIFIED:"true",AEC_RECRUITMENT_HMAC_SECRET:"b".repeat(32)};
const c={action:"assign_lead",id:"lead",revision:1,assignee:"recruiter",op:"302254dc-dfa5-4256-9e20-1ba26a7f8fab"};
const req=(data:unknown=c,from=origin)=>POST(new Request(origin+"/api/v1/staff/recruitment",{method:"POST",headers:{origin:from,"content-type":"application/json"},body:JSON.stringify(data)}));
beforeEach(()=>{vi.resetAllMocks();for(const [k,v]of Object.entries(env))vi.stubEnv(k,v);mock.mockResolvedValue({kind:"saved"});});
afterEach(()=>vi.unstubAllEnvs());
describe("recruitment mutation boundary",()=>{
  it("fails closed without config, cross origin and invalid injected fields",async()=>{
    expect((await req(c,"https://evil.example.invalid")).status).toBe(403);
    expect((await req({...c,teamId:"other"})).status).toBe(400);
    vi.stubEnv("AEC_RECRUITMENT_ENABLED","false");
    expect((await req()).status).toBe(503);
    expect(mock).not.toHaveBeenCalled();
  });
  it("only acknowledges committed/replayed outcomes and hides internal errors",async()=>{
    const result=await req();expect(result.status).toBe(200);expect(await result.json()).toEqual({ok:true,code:"SAVED"});expect(result.headers.get("cache-control")).toContain("no-store");
    mock.mockResolvedValue({kind:"denied"});expect((await req()).status).toBe(404);
    mock.mockResolvedValue({kind:"conflict"});expect((await req()).status).toBe(409);
    mock.mockRejectedValue(Error("synthetic internal data"));const failed=await req();expect(failed.status).toBe(503);expect(await failed.text()).not.toContain("synthetic internal data");
  });
});


it("permits only scoped withdrawal when recruitment processing is suspended",async()=>{
  vi.stubEnv("AEC_RECRUITMENT_ENABLED","false");
  expect((await req()).status).toBe(503);
  const revoke={action:"revoke_introduction",id:"submission",revision:2,reference:"WITHDRAW-1",attested:true,op:c.op};
  expect((await req(revoke)).status).toBe(200);
  expect(mock).toHaveBeenCalledExactlyOnceWith(revoke);
  vi.stubEnv("AEC_RECRUITMENT_STAGING_VERIFIED","false");
  expect((await req(revoke)).status).toBe(503);
});

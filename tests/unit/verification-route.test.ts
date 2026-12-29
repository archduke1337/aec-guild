import {vi,beforeEach,afterEach,describe,it,expect} from "vitest";
const mocks=vi.hoisted(()=>({verification:vi.fn(),staff:vi.fn(),upload:vi.fn(),download:vi.fn(),retry:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/server/verification/commands",()=>({runVerification:mocks.verification}));
vi.mock("@/server/verification/files",async orig=>{const real=await orig<typeof import("@/server/verification/files")>();return {...real,evidenceActor:mocks.staff,uploadEvidence:mocks.upload,downloadEvidence:mocks.download};});
vi.mock("@/server/auth/session",()=>({currentStaff:vi.fn()}));
vi.mock("@/server/notifications/monitor",async orig=>{const real=await orig<typeof import("@/server/notifications/monitor")>();return {...real,retryNotification:mocks.retry};});
import {POST as verify} from "@/app/api/v1/staff/verification/route";
import {POST as upload,GET as download} from "@/app/api/v1/staff/verification/[id]/evidence/route";
import {POST as retry} from "@/app/api/v1/staff/notifications/route";
import {MAX_PDF} from "@/domains/verification/evidence";
const origin="https://guild.example.invalid";
const env={APPWRITE_ENDPOINT:"https://appwrite.example.invalid/v1",APPWRITE_PROJECT_ID:"dev",APPWRITE_DATABASE_ID:"db",APPWRITE_STAFF_TEAM_ID:"team",APPWRITE_RUNTIME_API_KEY:"synthetic-runtime",APP_BASE_URL:origin,APPWRITE_AUTH_ENABLED:"true",APPWRITE_AUTH_API_KEY:"synthetic-auth",APPWRITE_LOGIN_RATE_SECRET:"l".repeat(32),AEC_RECRUITMENT_ENABLED:"true",AEC_RECRUITMENT_STAGING_VERIFIED:"true",AEC_RECRUITMENT_HMAC_SECRET:"r".repeat(32),AEC_VERIFICATION_ENABLED:"true",AEC_VERIFICATION_STAGING_VERIFIED:"true",AEC_VERIFICATION_CONSENT_APPROVED:"true",AEC_VERIFICATION_POLICY_VERSION:"v1",AEC_VERIFICATION_HMAC_SECRET:"v".repeat(32),AEC_EVIDENCE_UPLOADS_ENABLED:"true",AEC_EVIDENCE_SCANNER_VERIFIED:"true",APPWRITE_VERIFICATION_BUCKET_ID:"verification",APPWRITE_EVIDENCE_FILES_API_KEY:"synthetic-files",AEC_EVIDENCE_SCAN_SECRET:"s".repeat(32),AEC_NOTIFICATION_MONITOR_ENABLED:"true"};
const op="302254dc-dfa5-4256-9e20-1ba26a7f8fab",id="check",params={params:Promise.resolve({id})};
const json=(body:unknown,from=origin)=>new Request(origin,{method:"POST",headers:{origin:from,"content-type":"application/json"},body:JSON.stringify(body)});
const pdf=(body:Buffer=Buffer.from("%PDF-1.7\nSynthetic document\n%%EOF\n"),from=origin)=>new Request(origin,{method:"POST",headers:{origin:from,"content-type":"application/pdf"},body:new Uint8Array(body)});
beforeEach(()=>{vi.resetAllMocks();for(const [k,v]of Object.entries(env))vi.stubEnv(k,v);mocks.verification.mockResolvedValue({kind:"saved"});mocks.staff.mockResolvedValue({});mocks.upload.mockResolvedValue({kind:"saved"});mocks.download.mockResolvedValue(Buffer.from("%PDF-1.7\nSynthetic document\n%%EOF\n"));mocks.retry.mockResolvedValue({kind:"saved"});});
afterEach(()=>vi.unstubAllEnvs());
describe("Phase 5 route boundaries",()=>{
 it("verification gates, origin, strict input and generic access denial",async()=>{
  const c={action:"start_check",id,revision:1,op};
  expect((await verify(json(c,"https://other.invalid"))).status).toBe(403);
  expect((await verify(json({...c,assignedVerifierId:"injected"}))).status).toBe(400);
  mocks.verification.mockResolvedValue({kind:"denied"});expect((await verify(json(c))).status).toBe(404);
  vi.stubEnv("AEC_VERIFICATION_CONSENT_APPROVED","false");expect((await verify(json(c))).status).toBe(503);
 });
 it("PDF route requires separate gate, staff and origin; actual body capped",async()=>{
  expect((await upload(pdf(undefined,"https://other.invalid"),params)).status).toBe(403);
  mocks.staff.mockResolvedValueOnce(null);expect((await upload(pdf(),params)).status).toBe(404);
  expect((await upload(pdf(Buffer.alloc(MAX_PDF+1)),params)).status).toBe(413);
  expect((await upload(pdf(Buffer.from("not pdf")),params)).status).toBe(400);
  expect(mocks.upload).not.toHaveBeenCalled();
  expect((await upload(pdf(),params)).status).toBe(200);
  vi.stubEnv("AEC_EVIDENCE_SCANNER_VERIFIED","false");expect((await upload(pdf(),params)).status).toBe(503);
 });
 it("download uses attachment/no-store and conceals unauthorized file; no raw provider error",async()=>{
  const r=await download(new Request(origin),params);expect(r.status).toBe(200);expect(r.headers.get("content-disposition")).toContain("attachment");expect(r.headers.get("cache-control")).toContain("no-store");
  mocks.staff.mockResolvedValueOnce(null);expect((await download(new Request(origin),params)).status).toBe(404);
  mocks.download.mockRejectedValueOnce(Error("raw provider data"));const failed=await download(new Request(origin),params);expect(failed.status).toBe(503);expect(await failed.text()).not.toContain("raw provider data");
 });
 it("notification retry only accepts expected state identity fields",async()=>{
  const c={action:"retry_intake_notification",id,revision:1,op,expectedNextAttemptAt:"2026-12-28T12:00:00Z"};
  expect((await retry(json({...c,status:"pending"}))).status).toBe(400);
  expect((await retry(json(c,"https://other.invalid"))).status).toBe(403);
  expect((await retry(json(c))).status).toBe(200);
  vi.stubEnv("AEC_NOTIFICATION_MONITOR_ENABLED","false");expect((await retry(json(c))).status).toBe(503);
 });
});

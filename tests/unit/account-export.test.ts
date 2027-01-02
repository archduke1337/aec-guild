import {describe,it,expect,vi,beforeEach} from "vitest";
const current=vi.hoisted(()=>vi.fn());
vi.mock("@/server/portals/session",async()=>({currentPortal:current,portalKind:(await import("zod")).z.enum(["candidate","employer"])}));
import {GET} from "@/app/api/v1/portal/[kind]/export/route";
const call=(kind="candidate")=>GET(new Request("https://example.invalid/export"),{params:Promise.resolve({kind})});
beforeEach(()=>{current.mockReset();});
describe("account profile export",()=>{
 it("denies unauthenticated and invalid roles",async()=>{
  expect((await call("owner")).status).toBe(404);expect(current).not.toHaveBeenCalled();
  current.mockResolvedValue(null);expect((await call()).status).toBe(401);
 });
 it("exports an explicit own-profile projection without provider or internal fields",async()=>{
  current.mockResolvedValue({userId:"a",email:"synthetic@example.invalid",emailVerified:false,secret:"never-export",profile:{authUserId:"a",kind:"candidate",displayName:"Synthetic",internalNote:"private"}});
  const r=await call(),body=await r.json();expect(r.status).toBe(200);
  expect(r.headers.get("cache-control")).toContain("no-store");expect(r.headers.get("content-disposition")).toContain("attachment");
  expect(body.scope).toBe("account-profile");expect(body.account.displayName).toBe("Synthetic");expect(JSON.stringify(body)).not.toContain("never-export");expect(body.account).not.toHaveProperty("internalNote");
 });
 it("denies mismatched ownership or kind and handles provider failure",async()=>{
  current.mockResolvedValue({userId:"a",profile:{authUserId:"b",kind:"candidate"}});expect((await call()).status).toBe(403);
  current.mockResolvedValue({userId:"a",profile:{authUserId:"a",kind:"employer"}});expect((await call()).status).toBe(403);
  current.mockRejectedValue(Error("provider"));expect((await call()).status).toBe(503);
 });
});

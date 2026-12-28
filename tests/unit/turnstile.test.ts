import { afterEach,describe,expect,it,vi } from "vitest";
vi.mock("server-only",()=>({}));
import { verifyTurnstile } from "@/server/security/turnstile";
import { challengeActions } from "@/domains/intake/contracts";
import type { IntakeConfig } from "@/config/intake-env";
const cfg={APP_BASE_URL:"https://guild.example.invalid",TURNSTILE_SECRET_KEY:"synthetic-only"} as IntakeConfig;
afterEach(()=>vi.unstubAllGlobals());
describe("challenge verification",()=>{
  it("binds accepted token to configured hostname and intake action",async()=>{
    const fn=vi.fn().mockResolvedValue(new Response(JSON.stringify({success:true,hostname:"guild.example.invalid",action:challengeActions.professional})));
    vi.stubGlobal("fetch",fn);
    expect(await verifyTurnstile("synthetic","professional",cfg)).toBe(true);
    expect(fn.mock.calls[0][0]).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
  });
  it.each([{success:true,hostname:"wrong.example.invalid",action:challengeActions.professional},{success:true,hostname:"guild.example.invalid",action:challengeActions.employer},{success:false}])("denies invalid provider claims",async(payload)=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify(payload))));
    expect(await verifyTurnstile("synthetic","professional",cfg)).toBe(false);
  });
  it("fails closed on transport failure",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockRejectedValue(Error("offline")));
    await expect(verifyTurnstile("synthetic","professional",cfg)).rejects.toThrow();
  });
});

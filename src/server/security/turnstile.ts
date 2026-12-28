import "server-only";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import type { IntakeConfig } from "@/config/intake-env";
import { challengeActions } from "@/domains/intake/contracts";
import type { IntakeKind } from "@/domains/intake/schemas";

const resultSchema=z.object({success:z.boolean(),hostname:z.string().optional(),action:z.string().optional()});
/** No client IP or client-supplied hostname is trusted, no bypass on provider error. */
export async function verifyTurnstile(token:string,kind:IntakeKind|"job_application",config:IntakeConfig){
  const body=new URLSearchParams({secret:config.TURNSTILE_SECRET_KEY,response:token,idempotency_key:randomUUID()});
  const res=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
    method:"POST",body,cache:"no-store",signal:AbortSignal.timeout(5000),redirect:"error",
  });
  if(!res.ok)throw new Error("Challenge service unavailable");
  const parsed=resultSchema.safeParse(await res.json());
  if(!parsed.success)throw new Error("Invalid challenge response");
  return parsed.data.success&&parsed.data.hostname===new URL(config.APP_BASE_URL).hostname&&parsed.data.action===(kind==="job_application"?"job_application":challengeActions[kind]);
}

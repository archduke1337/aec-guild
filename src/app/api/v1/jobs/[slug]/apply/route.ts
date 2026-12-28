import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getApplicationConfig } from "@/config/jobs-env";
import { slugSchema } from "@/domains/jobs/contracts";
import { professionalIntake } from "@/domains/intake/schemas";
import { sameOrigin } from "@/server/auth/cookie";
import { readBoundedJson } from "@/server/security/bounded-json";
import { verifyTurnstile } from "@/server/security/turnstile";
import { allowLogin } from "@/server/security/login-limiter";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { submitJobApplication } from "@/server/jobs/apply";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
const envelope=z.strictObject({payload:professionalIntake,challengeToken:z.string().min(1).max(2048)});
export async function POST(request:Request,{params}:{params:Promise<{slug:string}>}){
  const requestId=randomUUID();
  const fail=(code:string,status:number)=>NextResponse.json({ok:false,code,requestId},{status,headers});
  const config=getApplicationConfig(process.env),slug=slugSchema.safeParse((await params).slug);
  if(!config)return fail("INTAKE_UNAVAILABLE",503);
  if(!slug.success)return fail("JOB_UNAVAILABLE",404);
  if(!sameOrigin(request.headers.get("origin"),config.jobs.APP_BASE_URL))return fail("FORBIDDEN",403);
  const raw=await readBoundedJson(request);
  if(!raw.ok)return fail("VALIDATION",raw.code==="TOO_LARGE"?413:400);
  const parsed=envelope.safeParse(raw.value);
  if(!parsed.success)return fail("VALIDATION",400);
  const {payload,challengeToken}=parsed.data;
  if(payload.policyVersion!==config.intake.AEC_CONSENT_POLICY_VERSION)return fail("POLICY_CHANGED",409);
  try{
    if(!await verifyTurnstile(challengeToken,"job_application",config.intake))return fail("CHALLENGE",403);
    // Share the durable intake abuse budget across registration/application.
    if(!await allowLogin(payload.email,config.intake.AEC_INTAKE_HMAC_SECRET,"intake"))return fail("RATE_LIMITED",429);
    const result=await submitJobApplication(createRuntimeClient(),config.jobs,payload,slug.data,config.intake.AEC_INTAKE_HMAC_SECRET,config.intake.AEC_GUEST_EMAIL_VERIFIED==="true");
    if(result.kind==="unavailable")return fail("JOB_UNAVAILABLE",409);
    if(result.kind==="conflict")return fail("CONFLICT",409);
    return NextResponse.json({ok:true,referenceId:result.receipt.reference},{status:result.kind==="created"?201:200,headers});
  }catch{return fail("TEMPORARY_FAILURE",503);}
}

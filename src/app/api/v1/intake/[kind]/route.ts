import { NextResponse } from "next/server";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { getIntakeConfig } from "@/config/intake-env";
import { intakeKinds,intakeSchemas } from "@/domains/intake/schemas";
import type { ValidIntake } from "@/domains/intake/contracts";
import { sameOrigin } from "@/server/auth/cookie";
import { readBoundedJson } from "@/server/security/bounded-json";
import { verifyTurnstile } from "@/server/security/turnstile";
import { allowLogin } from "@/server/security/login-limiter";
import { createIntakeStore } from "@/server/intake/appwrite-store";
import { submitIntake } from "@/server/intake/submit";

export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
const bodySchema=z.strictObject({payload:z.unknown(),challengeToken:z.string().min(1).max(2048)});

export async function POST(request:Request,{params}:{params:Promise<{kind:string}>}){
  const requestId=randomUUID();
  const fail=(code:string,message:string,status:number)=>NextResponse.json({ok:false,code,message,requestId},{status,headers});
  const kind=z.enum(intakeKinds).safeParse((await params).kind);
  if(!kind.success)return fail("NOT_FOUND","Submission type unavailable.",404);
  const config=getIntakeConfig(process.env);
  if(!config)return fail("INTAKE_UNAVAILABLE","Registration is not open yet.",503);
  if(!sameOrigin(request.headers.get("origin"),config.APP_BASE_URL))return fail("FORBIDDEN","Request not permitted.",403);
  const raw=await readBoundedJson(request);
  if(!raw.ok)return fail(raw.code,"Invalid submission.",raw.code==="TOO_LARGE"?413:400);
  const envelope=bodySchema.safeParse(raw.value);
  if(!envelope.success)return fail("VALIDATION","Check the form fields and verification.",400);
  const type=kind.data;
  // Each strict schema independently rejects extra fields (ownerId/teamId/status/etc).
  const parsed=intakeSchemas[type].safeParse(envelope.data.payload);
  if(!parsed.success)return fail("VALIDATION","Check the required fields and values.",400);
  if(parsed.data.policyVersion!==config.AEC_CONSENT_POLICY_VERSION)return fail("POLICY_CHANGED","The consent notice changed. Reload and review it before submitting.",409);
  try{
    if(!await verifyTurnstile(envelope.data.challengeToken,type,config))return fail("CHALLENGE","Complete the verification again.",403);
    if(!await allowLogin(parsed.data.email,config.AEC_INTAKE_HMAC_SECRET,"intake"))return fail("RATE_LIMITED","Too many submissions. Try again later.",429);
    // Discriminator and validated payload correspond by construction.
    const intake={kind:type,payload:parsed.data} as ValidIntake;
    const result=await submitIntake(createIntakeStore(),intake,config.APPWRITE_STAFF_TEAM_ID,config.AEC_INTAKE_HMAC_SECRET,config.AEC_GUEST_EMAIL_VERIFIED==="true");
    if(result.kind==="conflict")return fail("CONFLICT","Submission key has already been used. Review the form and retry.",409);
    return NextResponse.json({ok:true,referenceId:result.receipt.reference},{status:result.kind==="created"?201:200,headers});
  }catch{
    // No raw Appwrite responses, body logging, contact enumeration, or false success.
    return fail("TEMPORARY_FAILURE","We could not confirm your submission. Retry without changing your details.",503);
  }
}

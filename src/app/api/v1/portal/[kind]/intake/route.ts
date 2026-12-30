import { NextResponse } from "next/server";
import { z } from "zod";
import { getPortalIntakeConfig } from "@/config/portal-env";
import { employerIntake,professionalIntake } from "@/domains/intake/schemas";
import { currentPortal,portalKind } from "@/server/portals/session";
import { sameOrigin } from "@/server/auth/cookie";
import { readBoundedJson } from "@/server/security/bounded-json";
import { verifyTurnstile } from "@/server/security/turnstile";
import { allowLogin } from "@/server/security/login-limiter";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { submitAccountIntake } from "@/server/portals/recruitment";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
const envelope=z.strictObject({payload:z.unknown(),challengeToken:z.string().min(1).max(2048)});
export async function POST(request:Request,{params}:{params:Promise<{kind:string}>}){
  const fail=(code:string,status:number)=>NextResponse.json({ok:false,code},{status,headers});
  const config=getPortalIntakeConfig(process.env),kind=portalKind.safeParse((await params).kind);
  if(!kind.success)return fail("NOT_FOUND",404);
  if(!config)return fail("INTAKE_UNAVAILABLE",503);
  if(!sameOrigin(request.headers.get("origin"),config.APP_BASE_URL))return fail("FORBIDDEN",403);
  try{
    const actor=await currentPortal(kind.data);
    if(!actor)return fail("FORBIDDEN",403);
    const body=await readBoundedJson(request);
    if(!body.ok)return fail("VALIDATION",body.code==="TOO_LARGE"?413:400);
    const raw=envelope.safeParse(body.value);if(!raw.success)return fail("VALIDATION",400);
    const type=kind.data==="candidate"?"professional":"employer";
    const p=type==="professional"?professionalIntake.safeParse(raw.data.payload):employerIntake.safeParse(raw.data.payload);
    if(!p.success)return fail("VALIDATION",400);
    if(p.data.policyVersion!==config.AEC_CONSENT_POLICY_VERSION)return fail("POLICY_CHANGED",409);
    if(!await verifyTurnstile(raw.data.challengeToken,type,config))return fail("CHALLENGE",403);
    if(!await allowLogin(actor.userId,config.AEC_INTAKE_HMAC_SECRET,"portal_intake"))return fail("RATE_LIMITED",429);
    const input=type==="professional"?{kind:type,payload:professionalIntake.parse(p.data)} as const:{kind:type,payload:employerIntake.parse(p.data)} as const;
    const result=await submitAccountIntake(createRuntimeClient(),actor,input,config.APPWRITE_STAFF_TEAM_ID,config.AEC_INTAKE_HMAC_SECRET);
    if(result.kind==="denied")return fail("FORBIDDEN",403);
    if(result.kind==="conflict")return fail("CONFLICT",409);
    return NextResponse.json({ok:true,referenceId:result.receipt.reference},{status:result.kind==="created"?201:200,headers});
  }catch{return fail("TEMPORARY_FAILURE",503);}
}

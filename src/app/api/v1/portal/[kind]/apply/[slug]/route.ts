import { NextResponse } from "next/server";
import { getPortalApplicationConfig } from "@/config/portal-env";
import { currentPortal } from "@/server/portals/session";
import { sameOrigin } from "@/server/auth/cookie";
import { readSmallForm,exactFormFields } from "@/server/security/form";
import { slugSchema } from "@/domains/jobs/contracts";
import { allowLogin } from "@/server/security/login-limiter";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { submitAccountApplication } from "@/server/portals/recruitment";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
export async function POST(request:Request,{params}:{params:Promise<{kind:string;slug:string}>}){
  const p=await params,slug=slugSchema.safeParse(p.slug),config=getPortalApplicationConfig(process.env);
  const fail=(status:number)=>NextResponse.json({ok:false},{status,headers});
  if(p.kind!=="candidate"||!slug.success)return fail(404);
  if(!config)return fail(503);
  if(!sameOrigin(request.headers.get("origin"),config.jobs.APP_BASE_URL))return fail(403);
  const go=(path:string)=>NextResponse.redirect(new URL(path,config.jobs.APP_BASE_URL),{status:303,headers});
  const back="/jobs/"+slug.data+"/apply";
  try{
    const actor=await currentPortal("candidate");
    if(!actor)return go("/portal/candidate/login");
    const form=await readSmallForm(request);
    if(!form||!exactFormFields(form,["consent","policyVersion"])||form.get("consent")!=="yes"||form.get("policyVersion")!==config.intake.AEC_CONSENT_POLICY_VERSION)return go(back+"?notice=consent");
    if(!await allowLogin(actor.userId,config.intake.AEC_INTAKE_HMAC_SECRET,"portal_intake"))return go(back+"?notice=limited");
    const result=await submitAccountApplication(createRuntimeClient(),actor,config,slug.data);
    if(result.kind==="created"||result.kind==="replayed")return go("/portal/candidate?notice=application");
    return go(back+"?notice="+(result.kind==="unavailable"?"unavailable":"failed"));
  }catch{return go(back+"?notice=failed");}
}

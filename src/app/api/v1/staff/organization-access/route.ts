import { NextResponse } from "next/server";
import { getOrganizationAccessConfig,getOrganizationGovernanceConfig } from "@/config/account-governance-env";
import { currentStaff } from "@/server/auth/session";
import { authorize } from "@/server/authorization/policy";
import { sameOrigin } from "@/server/auth/cookie";
import { readSmallForm,exactFormFields } from "@/server/security/form";
import { allowLogin } from "@/server/security/login-limiter";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { changeOrganizationAccess,orgAccessInput } from "@/server/organizations/access";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
export async function POST(request:Request){
  const cfg=getOrganizationGovernanceConfig(process.env),fail=(status:number)=>NextResponse.json({ok:false},{status,headers});
  if(!cfg)return fail(503);if(!sameOrigin(request.headers.get("origin"),cfg.APP_BASE_URL))return fail(403);
  try{
    const session=await currentStaff();if(session.status!=="authenticated"||!authorize(session.actor,"recruitment.manage",{confirmedTeamAccess:true}))return fail(403);
    const form=await readSmallForm(request);if(!form)return fail(400);
    const action=form.get("action"),fields=action==="grant"?["action","organizationId","reference","reviewRef","attested"]:["action","organizationId","memberId","revision"];
    if(!exactFormFields(form,fields))return fail(400);
    const input=orgAccessInput.safeParse(Object.fromEntries(form));if(!input.success)return fail(400);
    if(input.data.action==="grant"&&!getOrganizationAccessConfig(process.env))return fail(503);
    if(!await allowLogin(session.actor.userId,cfg.APPWRITE_LOGIN_RATE_SECRET,"org_access"))return fail(429);
    const result=await changeOrganizationAccess(createRuntimeClient(),session.actor,input.data);
    return result==="denied"?fail(404):NextResponse.redirect(new URL("/workspace/organizations/"+input.data.organizationId+"/access?notice="+result,cfg.APP_BASE_URL),{status:303,headers});
  }catch{return fail(503);}
}

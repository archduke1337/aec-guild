import { NextResponse } from "next/server";
import { getPortalPrivacyConfig } from "@/config/account-governance-env";
import { currentPortal,portalKind } from "@/server/portals/session";
import { sameOrigin } from "@/server/auth/cookie";
import { readSmallForm,exactFormFields } from "@/server/security/form";
import { allowLogin } from "@/server/security/login-limiter";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { privacyInput,withdrawPortalConsent } from "@/server/portals/privacy";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
export async function POST(request:Request,{params}:{params:Promise<{kind:string}>}){
  const kind=portalKind.safeParse((await params).kind),cfg=getPortalPrivacyConfig(process.env),fail=(status:number)=>NextResponse.json({ok:false},{status,headers});
  if(!kind.success)return fail(404);if(!cfg)return fail(503);
  if(!sameOrigin(request.headers.get("origin"),cfg.APP_BASE_URL))return fail(403);
  const go=(notice:string)=>NextResponse.redirect(new URL("/portal/"+kind.data+"/privacy?notice="+notice,cfg.APP_BASE_URL),{status:303,headers});
  try{
    const actor=await currentPortal(kind.data);if(!actor)return fail(403);
    const form=await readSmallForm(request);if(!form||!exactFormFields(form,["reference","purpose","confirm"]))return fail(400);
    const input=privacyInput.safeParse(Object.fromEntries(form));if(!input.success)return fail(400);
    if(!await allowLogin(actor.userId,cfg.APPWRITE_LOGIN_RATE_SECRET,"portal_privacy"))return fail(429);
    const result=await withdrawPortalConsent(createRuntimeClient(),actor,cfg.APPWRITE_STAFF_TEAM_ID,input.data);
    return result==="denied"?fail(404):go(result);
  }catch{return go("unconfirmed");}
}

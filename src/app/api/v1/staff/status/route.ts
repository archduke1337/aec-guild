import { NextResponse } from "next/server";
import { getAuthConfig } from "@/config/appwrite-env";
import { currentStaff } from "@/server/auth/session";
import { sameOrigin } from "@/server/auth/cookie";
import { authorize } from "@/server/authorization/policy";
import { readSmallForm,exactFormFields } from "@/server/security/form";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { statusInput,setStaffStatus } from "@/server/auth/staff-status";
import { allowLogin } from "@/server/security/login-limiter";
export const runtime="nodejs";
export async function POST(request:Request){
  const cfg=getAuthConfig(process.env),headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
  const fail=(status:number)=>NextResponse.json({ok:false},{status,headers});
  if(!cfg||!process.env.APPWRITE_API_KEY)return fail(503);
  if(!sameOrigin(request.headers.get("origin"),cfg.APP_BASE_URL))return fail(403);
  try{
    const session=await currentStaff();
    if(session.status!=="authenticated"||!authorize(session.actor,"staff.manage"))return fail(403);
    const f=await readSmallForm(request);
    if(!f||!exactFormFields(f,["action","userId"]))return fail(400);
    const parsed=statusInput.safeParse(Object.fromEntries(f));if(!parsed.success)return fail(400);
    if(!await allowLogin(session.actor.userId,cfg.APPWRITE_LOGIN_RATE_SECRET,"staff_invite"))return fail(429);
    const result=await setStaffStatus(createRuntimeClient(),session.actor,parsed.data);
    return NextResponse.redirect(new URL("/workspace/staff?notice="+result,cfg.APP_BASE_URL),{status:303,headers});
  }catch{return fail(503);}
}

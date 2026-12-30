import { NextResponse } from "next/server";
import { getStaffLifecycleConfig } from "@/config/account-governance-env";
import { currentStaff } from "@/server/auth/session";
import { authorize } from "@/server/authorization/policy";
import { sameOrigin } from "@/server/auth/cookie";
import { readSmallForm,exactFormFields } from "@/server/security/form";
import { allowLogin } from "@/server/security/login-limiter";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { changeStaffLifecycle,staffLifecycleInput } from "@/server/auth/staff-lifecycle";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
export async function POST(request:Request){
  const cfg=getStaffLifecycleConfig(process.env),fail=(status:number)=>NextResponse.json({ok:false},{status,headers});
  if(!cfg)return fail(503);if(!sameOrigin(request.headers.get("origin"),cfg.APP_BASE_URL))return fail(403);
  try{
    const session=await currentStaff();if(session.status!=="authenticated"||!authorize(session.actor,"staff.manage"))return fail(403);
    const form=await readSmallForm(request);if(!form||!exactFormFields(form,form.get("action")==="role"?["action","userId","role","attested"]:["action","userId"]))return fail(400);
    const input=staffLifecycleInput.safeParse(Object.fromEntries(form));if(!input.success)return fail(400);if(input.data.action==="reissue")return fail(410);
    if(!await allowLogin(session.actor.userId,cfg.APPWRITE_LOGIN_RATE_SECRET,"staff_invite"))return fail(429);
    const result=await changeStaffLifecycle(createRuntimeClient(),session.actor,input.data);
    if(result.kind==="reissued")return NextResponse.json({ok:true,code:result.code,expiresAt:result.expiresAt},{status:200,headers});
    if(result.kind==="saved")return NextResponse.json({ok:true},{status:200,headers});
    return fail(result.kind==="denied"?403:result.kind==="busy"?409:503);
  }catch{return fail(503);}
}

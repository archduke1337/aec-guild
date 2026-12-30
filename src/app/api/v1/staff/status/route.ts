import { NextResponse } from "next/server";
import { getStaffLifecycleConfig } from "@/config/account-governance-env";
import { withStaffLifecycleLock } from "@/server/auth/staff-lifecycle-lock";
import { getAuthConfig } from "@/config/appwrite-env";
import { currentStaff } from "@/server/auth/session";
import { sameOrigin } from "@/server/auth/cookie";
import { authorize } from "@/server/authorization/policy";
import { readSmallForm,exactFormFields } from "@/server/security/form";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { statusInput,setStaffStatus,canManageStaffTarget } from "@/server/auth/staff-status";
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
    const db=createRuntimeClient();
    const run=()=>setStaffStatus(db,session.actor,parsed.data);
    const attested=getStaffLifecycleConfig(process.env);
    if(attested&&!await canManageStaffTarget(db,session.actor,parsed.data.userId))return fail(403);
    const locked=attested?await withStaffLifecycleLock(db,session.actor.teamId,parsed.data.userId,parsed.data.action,run,r=>r!=="unconfirmed"):null;
    const result=locked?locked.kind==="ok"?locked.value:locked.kind:await run();
    return NextResponse.redirect(new URL("/workspace/staff?notice="+result,cfg.APP_BASE_URL),{status:303,headers});
  }catch{return fail(503);}
}

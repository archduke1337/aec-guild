import { NextResponse } from "next/server";
import { getAuthConfig } from "@/config/appwrite-env";
import { sameOrigin } from "@/server/auth/cookie";
import { currentStaff } from "@/server/auth/session";
import { authorize } from "@/server/authorization/policy";
import { exactFormFields,readSmallForm } from "@/server/security/form";
import { issueStaffInvite,inviteInput } from "@/server/auth/invites";
import { allowLogin } from "@/server/security/login-limiter";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
export const runtime="nodejs";
export async function POST(request:Request){
  const c=getAuthConfig(process.env);
  const fail=(status:number)=>NextResponse.json({ok:false},{status,headers});
  if(!c||!process.env.APPWRITE_API_KEY)return fail(503);
  if(!sameOrigin(request.headers.get("origin"),c.APP_BASE_URL))return fail(403);
  try{
    const session=await currentStaff();
    if(session.status!=="authenticated"||!authorize(session.actor,"staff.manage"))return fail(403);
    const form=await readSmallForm(request);
    if(!form||!exactFormFields(form,["email","name","role"]))return fail(400);
    const data=inviteInput.safeParse(Object.fromEntries(form));
    if(!data.success)return fail(400);
    if(!await allowLogin(session.actor.userId,c.APPWRITE_LOGIN_RATE_SECRET,"staff_invite"))return fail(429);
    const invite=await issueStaffInvite(data.data,session.actor.teamId,session.actor);
    return NextResponse.json({ok:true,...invite},{status:201,headers});
  }catch{return fail(503);}
}

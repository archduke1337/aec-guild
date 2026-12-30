import {NextResponse} from "next/server";
import {getAuthConfig} from "@/config/appwrite-env";
import {sameOrigin} from "@/server/auth/cookie";
import {currentStaff} from "@/server/auth/session";
import {authorize} from "@/server/authorization/policy";
import {readSmallForm,exactFormFields} from "@/server/security/form";
import {allowLogin} from "@/server/security/login-limiter";
import {createRuntimeClient} from "@/server/appwrite/clients";
import {directStaffInput,issueDirectStaffAccount} from "@/server/auth/staff-provisioning";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
export const runtime="nodejs";
export async function POST(request:Request){
  const cfg=getAuthConfig(process.env),fail=(status:number)=>NextResponse.json({ok:false},{status,headers});
  if(!cfg||!process.env.APPWRITE_API_KEY)return fail(503);
  if(!sameOrigin(request.headers.get("origin"),cfg.APP_BASE_URL))return fail(403);
  try{
    const session=await currentStaff();
    if(session.status!=="authenticated"||!authorize(session.actor,"staff.manage"))return fail(403);
    const form=await readSmallForm(request);
    if(!form||!exactFormFields(form,["name","email","role","password"]))return fail(400);
    const data=directStaffInput.safeParse(Object.fromEntries(form));if(!data.success)return fail(400);
    if(!await allowLogin(session.actor.userId,cfg.APPWRITE_LOGIN_RATE_SECRET,"staff_invite"))return fail(429);
    const result=await issueDirectStaffAccount(createRuntimeClient(),session.actor,data.data);
    return result.kind==="saved"?NextResponse.json({ok:true,userId:result.userId},{status:201,headers}):fail(result.kind==="conflict"?409:result.kind==="denied"?403:503);
  }catch{return fail(503);}
}

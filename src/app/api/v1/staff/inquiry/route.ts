import {NextResponse} from "next/server";
import {getAuthConfig} from "@/config/appwrite-env";
import {sameOrigin} from "@/server/auth/cookie";
import {currentStaff} from "@/server/auth/session";
import {authorize} from "@/server/authorization/policy";
import {createRuntimeClient} from "@/server/appwrite/clients";
import {readSmallForm,exactFormFields} from "@/server/security/form";
import {allowLogin} from "@/server/security/login-limiter";
import {inquiryInput,progressInquiry} from "@/server/governance/privacy";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
export const runtime="nodejs";
export async function POST(request:Request){
  const config=getAuthConfig(process.env),fail=(status:number)=>NextResponse.json({ok:false},{status,headers});
  if(!config)return fail(503);if(!sameOrigin(request.headers.get("origin"),config.APP_BASE_URL))return fail(403);
  try{
    const session=await currentStaff();if(session.status!=="authenticated"||!authorize(session.actor,"inquiry.update",{confirmedTeamAccess:true}))return fail(403);
    const form=await readSmallForm(request);if(!form||!exactFormFields(form,["requestId","current","target","attested"]))return fail(400);
    const input=inquiryInput.safeParse({...Object.fromEntries(form),attested:form.get("attested")==="yes"});if(!input.success)return fail(400);
    if(!await allowLogin(session.actor.userId,config.APPWRITE_LOGIN_RATE_SECRET,"inquiry"))return fail(429);
    const result=await progressInquiry(createRuntimeClient(),session.actor,input.data);
    if(result==="denied")return fail(404);
    return NextResponse.redirect(new URL("/workspace/privacy/"+input.data.requestId+"?notice="+result,config.APP_BASE_URL),{status:303,headers});
  }catch{return fail(503);}
}

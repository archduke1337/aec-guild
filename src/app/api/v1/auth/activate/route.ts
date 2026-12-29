import { NextResponse } from "next/server";
import { getAuthConfig } from "@/config/appwrite-env";
import { sameOrigin } from "@/server/auth/cookie";
import { readSmallForm,exactFormFields } from "@/server/security/form";
import { allowLogin } from "@/server/security/login-limiter";
import { activationSchema,activateStaff } from "@/server/auth/invites";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
export const runtime="nodejs";
export async function POST(request:Request){
  const c=getAuthConfig(process.env);
  if(!c||!process.env.APPWRITE_API_KEY)return NextResponse.json({ok:false},{status:503,headers});
  if(!sameOrigin(request.headers.get("origin"),c.APP_BASE_URL))return NextResponse.json({ok:false},{status:403,headers});
  const go=(path:string)=>NextResponse.redirect(new URL(path,c.APP_BASE_URL),{status:303,headers});
  const form=await readSmallForm(request);
  if(!form||!exactFormFields(form,["code","password","confirm"]))return go("/workspace/activate?notice=failed");
  const parsed=activationSchema.safeParse(Object.fromEntries(form));
  if(!parsed.success)return go("/workspace/activate?notice=failed");
  try{
    if(!await allowLogin(parsed.data.code.split(".")[0],c.APPWRITE_LOGIN_RATE_SECRET,"reset"))return go("/workspace/activate?notice=limited");
    if(await activateStaff(parsed.data.code,parsed.data.password))return go("/workspace/login?notice=activated");
  }catch{/* no secrets or private provider details in errors */}
  return go("/workspace/activate?notice=failed");
}

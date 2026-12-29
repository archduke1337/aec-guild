import { NextRequest,NextResponse } from "next/server";
import { Account,Client } from "node-appwrite";
import { randomUUID } from "node:crypto";
import { sealRecoveryToken,openRecoveryToken } from "@/server/auth/recovery-token";
import { revokeSession } from "@/server/auth/resolve";
import { z } from "zod";
import { getAuthConfig } from "@/config/appwrite-env";
import { authCookie,sameOrigin } from "@/server/auth/cookie";
import { allowLogin } from "@/server/security/login-limiter";
import { readSmallForm,exactFormFields } from "@/server/security/form";
import { appwriteId } from "@/domains/identity/staff";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
export async function POST(request:NextRequest){
  const config=getAuthConfig(process.env);
  if(!config||config.APPWRITE_RECOVERY_ENABLED!=="true")return NextResponse.json({ok:false,code:"AUTH_UNAVAILABLE"},{status:503,headers});
  const origin=config.APP_BASE_URL;
  const go=(path:string)=>NextResponse.redirect(new URL(path,origin),{status:303,headers});
  if(!sameOrigin(request.headers.get("origin"),origin))return NextResponse.json({ok:false,code:"FORBIDDEN"},{status:403,headers});
  const form=await readSmallForm(request);
  if(!form||!exactFormFields(form,form.get("step")==="request"?["step","email"]:["step","code","password","confirm"]))return go("/workspace/recovery?notice=failed");
  const account=new Account(new Client().setEndpoint(config.APPWRITE_ENDPOINT).setProject(config.APPWRITE_PROJECT_ID));
  const cookie=authCookie(origin,"recovery");
  if(form.get("step")==="request"){
    const email=z.email().trim().max(254).safeParse(form.get("email"));
    if(!email.success)return go("/workspace/recovery?notice=failed");
    // Identical visible response and cookie lifetime for nonexistent accounts,
    // provider errors and rate-limited requests; provider delivery is never claimed.
    let tokenId:string=randomUUID();
    try {
      if(await allowLogin(email.data,config.APPWRITE_LOGIN_RATE_SECRET,"recovery")){
        const token=await account.createRecoveryOTP({email:email.data});
        if(appwriteId.safeParse(token.$id).success)tokenId=token.$id;
      }
    }catch{/* intentionally generic */}
    const result=go("/workspace/recovery?notice=requested");
    result.cookies.set(cookie.name,sealRecoveryToken(tokenId,config.APPWRITE_LOGIN_RATE_SECRET),{...cookie.options,maxAge:900});
    return result;
  }
  const tokenId=openRecoveryToken(request.cookies.get(cookie.name)?.value??"",config.APPWRITE_LOGIN_RATE_SECRET);
  const parsed=z.strictObject({code:z.string().regex(/^\d{6}$/),password:z.string().min(12).max(256),confirm:z.string().max(256)}).refine(v=>v.password===v.confirm).safeParse({code:form.get("code"),password:form.get("password"),confirm:form.get("confirm")});
  if(form.get("step")!=="reset"||!tokenId||!appwriteId.safeParse(tokenId).success||!parsed.success)return go("/workspace/recovery?notice=failed");
  try{
    if(!await allowLogin(tokenId,config.APPWRITE_LOGIN_RATE_SECRET,"reset"))return go("/workspace/recovery?notice=failed");
    await account.updateRecoveryOTP({tokenId,secret:parsed.data.code,password:parsed.data.password});
    const result=go("/workspace/login?notice=recovered");
    result.cookies.set(cookie.name,"",{...cookie.options,maxAge:0});
    for(const kind of ["staff","mfa","challenge"] as const){
      const item=authCookie(origin,kind),secret=request.cookies.get(item.name)?.value;
      if(secret&&kind!=="challenge"){try{await revokeSession(secret);}catch{/* Local cookie still cleared. */}}
      result.cookies.set(item.name,"",{...item.options,maxAge:0});
    }
    return result;
  }catch{return go("/workspace/recovery?notice=failed");}
}

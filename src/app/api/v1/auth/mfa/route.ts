import { NextRequest,NextResponse } from "next/server";
import { AuthenticationFactor } from "node-appwrite";
import { z } from "zod";
import { getAuthConfig } from "@/config/appwrite-env";
import { createSessionClient } from "@/server/appwrite/clients";
import { authCookie,sameOrigin,providerSessionExpiry,staffCookie } from "@/server/auth/cookie";
import { resolveStaff,revokeSession } from "@/server/auth/resolve";
import { allowLogin } from "@/server/security/login-limiter";
import { readSmallForm,exactFormFields } from "@/server/security/form";
import { audit } from "@/server/security/audit";
import { appwriteId } from "@/domains/identity/staff";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};

export async function POST(request:NextRequest){
  const config=getAuthConfig(process.env);
  if(!config)return NextResponse.json({ok:false,code:"AUTH_UNAVAILABLE"},{status:503,headers});
  const origin=config.APP_BASE_URL;
  const go=(path:string)=>NextResponse.redirect(new URL(path,origin),{status:303,headers});
  if(!sameOrigin(request.headers.get("origin"),origin))return NextResponse.json({ok:false,code:"FORBIDDEN"},{status:403,headers});
  const pending=authCookie(origin,"mfa"),challengeCookie=authCookie(origin,"challenge");
  const secret=request.cookies.get(pending.name)?.value;
  if(!secret)return go("/workspace/login");
  const form=await readSmallForm(request);
  if(!form)return go("/workspace/mfa?notice=failed");
  const step=form.get("step");
  let verified=false;
  try{
    if(!exactFormFields(form,step==="start"?["step","factor"]:["step","otp"]))return go("/workspace/mfa?notice=failed");
    const account=createSessionClient(secret).account;
    if(!await allowLogin(secret,config.APPWRITE_LOGIN_RATE_SECRET,"mfa"))return go("/workspace/mfa?notice=limited");
    if(step==="start"){
      const factor=form.get("factor");
      if(factor!=="totp"&&factor!=="recoverycode")return go("/workspace/mfa?notice=failed");
      const available=await account.listMFAFactors();
      if(factor==="totp"?!available.totp:!available.recoveryCode)return go("/workspace/mfa?notice=failed");
      const challenge=await account.createMFAChallenge({factor:factor==="totp"?AuthenticationFactor.Totp:AuthenticationFactor.Recoverycode});
      if(!appwriteId.safeParse(challenge.$id).success)return go("/workspace/mfa?notice=failed");
      const result=go("/workspace/mfa");
      result.cookies.set(challengeCookie.name,challenge.$id,{...challengeCookie.options,maxAge:600});
      return result;
    }
    if(step!=="verify")return go("/workspace/mfa?notice=failed");
    const challengeId=request.cookies.get(challengeCookie.name)?.value;
    const code=z.string().trim().min(6).max(128).safeParse(form.get("otp"));
    if(!challengeId||!appwriteId.safeParse(challengeId).success||!code.success)return go("/workspace/mfa?notice=failed");
    await account.updateMFAChallenge({challengeId,otp:code.data});
    verified=true;
    const actor=await resolveStaff(secret,config.APPWRITE_STAFF_TEAM_ID);
    if(!actor){
      try{await revokeSession(secret);}catch{/* do not promote session */}
      const result=go("/workspace/login?notice=failed");
      for(const item of [pending,challengeCookie])result.cookies.set(item.name,"",{...item.options,maxAge:0});
      return result;
    }
    const session=await account.getSession({sessionId:"current"});
    const expires=providerSessionExpiry(session);
    if(!expires)throw new Error("Expired session");
    await audit({actorId:actor.userId,action:"staff.login",resourceType:"staff",resourceId:actor.userId,outcome:"allowed"});
    const result=go("/workspace");
    const regular=staffCookie(origin);
    result.cookies.set(regular.name,secret,{...regular.options,expires});
    for(const item of [pending,challengeCookie])result.cookies.set(item.name,"",{...item.options,maxAge:0});
    return result;
  }catch{
    if(verified){
      // A successful challenge followed by a policy/audit failure must not leave
      // a fully authenticated pending session behind.
      try{await revokeSession(secret);}catch{/* do not issue a staff cookie */}
      const result=go("/workspace/login?notice=failed");
      for(const item of [pending,challengeCookie])result.cookies.set(item.name,"",{...item.options,maxAge:0});
      return result;
    }
    return go("/workspace/mfa?notice=failed");
  }
}

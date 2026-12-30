import { NextResponse } from "next/server";
import { getAuthConfig } from "@/config/appwrite-env";
import { createAuthClient } from "@/server/appwrite/clients";
import { authCookie, loginInput, sameOrigin, providerSessionExpiry, staffCookie, sessionCookieValue } from "@/server/auth/cookie";
import { MfaRequired, resolveStaff, revokeSession } from "@/server/auth/resolve";
import { allowLogin } from "@/server/security/login-limiter";
import { audit } from "@/server/security/audit";
import { readSmallForm } from "@/server/security/form";

export const runtime="nodejs";
const noStore={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
function response(path:string,origin:string){
  return NextResponse.redirect(new URL(path,origin),{status:303,headers:noStore});
}

export async function POST(request:Request) {
  const config=getAuthConfig(process.env);
  if (!config) return NextResponse.json({ok:false,code:"AUTH_UNAVAILABLE"},{status:503,headers:noStore});
  const origin=config.APP_BASE_URL;
  if (!sameOrigin(request.headers.get("origin"),origin)) return NextResponse.json({ok:false,code:"FORBIDDEN"},{status:403,headers:noStore});
  const form=await readSmallForm(request);
  if (!form || form.getAll("email").length!==1 || form.getAll("password").length!==1 || Array.from(form.keys()).length!==2) return response("/workspace/login?notice=invalid",origin);
  const parsed=loginInput.safeParse({email:form.get("email"),password:form.get("password")});
  if (!parsed.success) return response("/workspace/login?notice=invalid",origin);
  let issuedSecret:string|undefined;
  try {
    if (!await allowLogin(parsed.data.email,config.APPWRITE_LOGIN_RATE_SECRET)) return response("/workspace/login?notice=limited",origin);
    const session=await createAuthClient(config).createEmailPasswordSession({email:parsed.data.email,password:parsed.data.password,duration:8*60*60});
    issuedSecret=session.secret;
    const expires=providerSessionExpiry(session);
    if (!issuedSecret || !expires) throw new Error("Session not issued");
    let actor;
    try {actor=await resolveStaff(issuedSecret,config.APPWRITE_STAFF_TEAM_ID);}
    catch(error) {
      if(!(error instanceof MfaRequired))throw error;
      const redirect=response("/workspace/mfa",origin);
      const pending=authCookie(origin,"mfa"),challenge=authCookie(origin,"challenge"),regular=staffCookie(origin);
      redirect.cookies.set(pending.name,issuedSecret,{...pending.options,expires:new Date(Math.min(expires.getTime(),Date.now()+600000))});
      redirect.cookies.set(challenge.name,"",{...challenge.options,maxAge:0});
      redirect.cookies.set(regular.name,"",{...regular.options,maxAge:0});
      return redirect;
    }
    if (!actor) throw new Error("Staff access denied");
    await audit({actorId:actor.userId,action:"staff.login",resourceType:"staff",resourceId:actor.userId,outcome:"allowed"});
    const redirect=response("/workspace",origin);
    const cookie=staffCookie(origin);
    const old=sessionCookieValue(request.headers,cookie.name);
    if(old&&old!==issuedSecret)try{await revokeSession(old);}catch{/* replace local session only */}
    redirect.cookies.set(cookie.name,issuedSecret,{...cookie.options,expires});
    for(const kind of ["mfa","challenge"] as const){const item=authCookie(origin,kind);redirect.cookies.set(item.name,"",{...item.options,maxAge:0});}
    return redirect;
  } catch {
    if (issuedSecret) { try { await revokeSession(issuedSecret); } catch { /* never issue a cookie on failure */ } }
    // Invalid account, revoked staff and provider failure use the same non-enumerating response.
    return response("/workspace/login?notice=failed",origin);
  }
}

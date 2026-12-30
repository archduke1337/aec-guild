import { NextRequest,NextResponse } from "next/server";
import { Account, Client } from "node-appwrite";
import { z } from "zod";
import { getAuthConfig } from "@/config/appwrite-env";
import { createAuthClient } from "@/server/appwrite/clients";
import { authCookie,loginInput,providerSessionExpiry,sameOrigin } from "@/server/auth/cookie";
import { revokeSession } from "@/server/auth/resolve";
import { allowLogin } from "@/server/security/login-limiter";
import { exactFormFields,readSmallForm } from "@/server/security/form";
import { portalKind,profileInput,resolvePortal,updatePortal,reservePortalAccount } from "@/server/portals/session";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
export const runtime="nodejs";
const registration=z.strictObject({email:z.email().trim().max(254),password:z.string().min(12).max(256),name:z.string().trim().min(1).max(120),acknowledge:z.literal("yes")});
export async function POST(request:NextRequest,{params}:{params:Promise<{kind:string}>}){
  const kind=portalKind.safeParse((await params).kind),c=getAuthConfig(process.env);
  if(!kind.success)return NextResponse.json({ok:false},{status:404,headers});
  if(!c||!process.env.APPWRITE_API_KEY)return NextResponse.json({ok:false},{status:503,headers});
  if(!sameOrigin(request.headers.get("origin"),c.APP_BASE_URL))return NextResponse.json({ok:false},{status:403,headers});
  const root="/portal/"+kind.data,go=(path:string)=>NextResponse.redirect(new URL(root+path,c.APP_BASE_URL),{status:303,headers});
  const cookie=authCookie(c.APP_BASE_URL,"portal"),old=request.cookies.get(cookie.name)?.value;
  const form=await readSmallForm(request),step=form?.get("step");
  if(!form)return go("/login?notice=failed");
  if(step==="logout"&&exactFormFields(form,["step"])){
    let revoked=true;if(old)try{await revokeSession(old);}catch{revoked=false;}
    const result=go("/login?notice="+(revoked?"signed-out":"logout-local"));result.cookies.set(cookie.name,"",{...cookie.options,maxAge:0});return result;
  }
  if(step==="save"&&exactFormFields(form,["step","displayName","headline","city"])){
    const parsed=profileInput.safeParse({displayName:form.get("displayName"),headline:form.get("headline"),city:form.get("city")});
    try{if(old&&parsed.success&&await updatePortal(old,kind.data,parsed.data,async userId=>allowLogin(userId,c.APPWRITE_LOGIN_RATE_SECRET,"portal_save")))return go("?notice=saved");}catch{/* fail closed */}
    return go("?notice=failed");
  }
  if(step!=="login"&&step!=="register")return go("/login?notice=failed");
  const register=step==="register",returnPath=register?"/register":"/login";
  if(!exactFormFields(form,register?["step","email","password","name","acknowledge"]:["step","email","password"]))return go(returnPath+"?notice=failed");
  const fields=Object.fromEntries(form);delete fields.step;
  const parsed=register?registration.safeParse(fields):loginInput.safeParse(fields);
  if(!parsed.success)return go(returnPath+"?notice=failed");
  let secret:string|undefined;
  try{
    if(!await allowLogin(parsed.data.email,c.APPWRITE_LOGIN_RATE_SECRET,"portal_login"))return go(returnPath+"?notice=limited");
    if(register){
      const input=registration.parse(fields);
      await reservePortalAccount(kind.data,input.name,userId=>new Account(new Client().setEndpoint(c.APPWRITE_ENDPOINT).setProject(c.APPWRITE_PROJECT_ID)).create({userId,email:input.email,password:input.password,name:input.name}));
    }
    const session=await createAuthClient(c).createEmailPasswordSession({email:parsed.data.email,password:parsed.data.password,duration:8*3600});
    secret=session.secret;const expires=providerSessionExpiry(session);
    if(!secret||!expires||!await resolvePortal(secret,kind.data))throw Error("Portal access denied");
    if(old&&old!==secret)try{await revokeSession(old);}catch{/* replace local session only */}
    const result=go("");result.cookies.set(cookie.name,secret,{...cookie.options,expires});return result;
  }catch{
    if(secret)try{await revokeSession(secret);}catch{/* never issue an invalid cookie */}
    return go(returnPath+"?notice=failed");
  }
}

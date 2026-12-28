import { NextResponse } from "next/server";
import { getAuthConfig } from "@/config/appwrite-env";
import { sameOrigin } from "@/server/auth/cookie";
import { readSmallForm } from "@/server/security/form";
import { withdrawConsent,withdrawInput } from "@/server/governance/privacy";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
export const runtime="nodejs";
export async function POST(request:Request){
  const config=getAuthConfig(process.env);
  if(!config)return NextResponse.json({ok:false,code:"AUTH_UNAVAILABLE"},{status:503,headers});
  if(!sameOrigin(request.headers.get("origin"),config.APP_BASE_URL))return NextResponse.json({ok:false,code:"FORBIDDEN"},{status:403,headers});
  const form=await readSmallForm(request);
  if(!form||Array.from(form.keys()).length!==3||["requestId","method","attested"].some(key=>form.getAll(key).length!==1))return NextResponse.json({ok:false,code:"VALIDATION"},{status:400,headers});
  const parsed=withdrawInput.safeParse({requestId:form.get("requestId"),method:form.get("method"),attested:form.get("attested")==="on"});
  if(!parsed.success)return NextResponse.json({ok:false,code:"VALIDATION"},{status:400,headers});
  let result;
  try{result=await withdrawConsent(parsed.data.requestId,parsed.data.method);}catch{result="unconfirmed";}
  if(result==="denied")return NextResponse.json({ok:false,code:"NOT_FOUND"},{status:404,headers});
  return NextResponse.redirect(new URL("/workspace/privacy/"+parsed.data.requestId+"?notice="+result,config.APP_BASE_URL),{status:303,headers});
}

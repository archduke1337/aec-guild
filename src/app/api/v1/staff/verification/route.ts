import { NextResponse } from "next/server";
import { getVerificationConfig } from "@/config/verification-env";
import { sameOrigin } from "@/server/auth/cookie";
import { readBoundedJson } from "@/server/security/bounded-json";
import { commandSchema } from "@/domains/verification/contracts";
import { runVerification } from "@/server/verification/commands";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
export async function POST(request:Request){
  const config=getVerificationConfig(process.env);
  const respond=(code:string,status:number)=>NextResponse.json({code,ok:status===200},{status,headers});
  if(!config)return respond("UNAVAILABLE",503);
  if(!sameOrigin(request.headers.get("origin"),config.APP_BASE_URL))return respond("FORBIDDEN",403);
  const body=await readBoundedJson(request);
  if(!body.ok)return respond("INVALID",body.code==="TOO_LARGE"?413:400);
  const parsed=commandSchema.safeParse(body.value);
  if(!parsed.success)return respond("INVALID",400);
  try{const result=await runVerification(parsed.data);return respond(result.kind.toUpperCase(),{saved:200,replayed:200,denied:404,conflict:409,invalid:400,blocked:409,unconfirmed:503}[result.kind]);}
  catch{return respond("UNCONFIRMED",503);}
}

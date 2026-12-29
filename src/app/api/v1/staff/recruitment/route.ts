import { NextResponse } from "next/server";
import { getRecruitmentConfig,getIntroductionWithdrawalConfig } from "@/config/recruitment-env";
import { sameOrigin } from "@/server/auth/cookie";
import { readBoundedJson } from "@/server/security/bounded-json";
import { commandSchema } from "@/domains/recruitment/contracts";
import { runCommand } from "@/server/recruitment/commands";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
export const runtime="nodejs";
export async function POST(request:Request){
  const normal=getRecruitmentConfig(process.env),config=normal??getIntroductionWithdrawalConfig(process.env);
  const respond=(code:string,status:number)=>NextResponse.json({code,ok:status===200},{status,headers});
  if(!config)return respond("UNAVAILABLE",503);
  if(!sameOrigin(request.headers.get("origin"),config.APP_BASE_URL))return respond("FORBIDDEN",403);
  const body=await readBoundedJson(request);
  if(!body.ok)return respond("INVALID",body.code==="TOO_LARGE"?413:400);
  const parsed=commandSchema.safeParse(body.value);
  if(!parsed.success)return respond("INVALID",400);
  if(!normal&&parsed.data.action!=="revoke_introduction")return respond("UNAVAILABLE",503);
  try{
    const result=await runCommand(parsed.data);
    const status:number=({saved:200,replayed:200,denied:404,conflict:409,invalid:400,blocked:409,unconfirmed:503} as Record<string,number>)[result.kind]??503;
    return respond(result.kind.toUpperCase(),status);
  }catch{return respond("UNCONFIRMED",503);}
}

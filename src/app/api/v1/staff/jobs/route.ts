import { NextResponse } from "next/server";
import { getJobsConfig } from "@/config/jobs-env";
import { sameOrigin } from "@/server/auth/cookie";
import { readBoundedJson } from "@/server/security/bounded-json";
import { jobCommandSchema } from "@/domains/jobs/contracts";
import { runJobCommand } from "@/server/jobs/commands";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
export async function POST(request:Request){
  const config=getJobsConfig(process.env);
  const respond=(code:string,status:number)=>NextResponse.json({code,ok:status===200},{status,headers});
  if(!config)return respond("UNAVAILABLE",503);
  if(!sameOrigin(request.headers.get("origin"),config.APP_BASE_URL))return respond("FORBIDDEN",403);
  const body=await readBoundedJson(request);
  if(!body.ok)return respond("INVALID",body.code==="TOO_LARGE"?413:400);
  const parsed=jobCommandSchema.safeParse(body.value);
  if(!parsed.success)return respond("INVALID",400);
  try{const result=await runJobCommand(parsed.data);return respond(result.kind.toUpperCase(),{saved:200,replayed:200,denied:404,conflict:409,invalid:400,blocked:409,unconfirmed:503}[result.kind]);}
  catch{return respond("UNCONFIRMED",503);}
}

import {NextResponse} from "next/server";
import {getAuthConfig} from "@/config/appwrite-env";
import {notificationMonitorEnabled} from "@/config/verification-env";
import {sameOrigin} from "@/server/auth/cookie";
import {readBoundedJson} from "@/server/security/bounded-json";
import {retrySchema,retryNotification} from "@/server/notifications/monitor";
export const runtime="nodejs";
const res=(code:string,status:number)=>NextResponse.json({ok:status===200,code},{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
export async function POST(request:Request){
  const cfg=getAuthConfig(process.env);if(!cfg||!notificationMonitorEnabled(process.env))return res("UNAVAILABLE",503);
  if(!sameOrigin(request.headers.get("origin"),cfg.APP_BASE_URL))return res("FORBIDDEN",403);
  const body=await readBoundedJson(request);if(!body.ok)return res("INVALID",body.code==="TOO_LARGE"?413:400);
  const parsed=retrySchema.safeParse(body.value);if(!parsed.success)return res("INVALID",400);
  try{const result=await retryNotification(parsed.data);return res(result.kind.toUpperCase(),{saved:200,replayed:200,denied:404,conflict:409,blocked:409,unconfirmed:503}[result.kind]);}
  catch{return res("UNCONFIRMED",503);}
}

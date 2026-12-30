import {NextResponse} from "next/server";
import {getAuthConfig} from "@/config/appwrite-env";
export const runtime="nodejs";
export async function POST(){
  return NextResponse.json({ok:false,code:"INVITATION_RETIRED"},{status:getAuthConfig(process.env)?410:503,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
}

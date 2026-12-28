import { NextRequest,NextResponse } from "next/server";
import { getAuthConfig } from "@/config/appwrite-env";
import { authCookie,staffCookie,sameOrigin } from "@/server/auth/cookie";
import { revokeSession,resolveStaff } from "@/server/auth/resolve";
import { audit } from "@/server/security/audit";

export const runtime="nodejs";
const noStore={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
export async function POST(request:NextRequest) {
  const config=getAuthConfig(process.env);
  if (!config) return NextResponse.json({ok:false,code:"AUTH_UNAVAILABLE"},{status:503,headers:noStore});
  if (!sameOrigin(request.headers.get("origin"),config.APP_BASE_URL)) return NextResponse.json({ok:false,code:"FORBIDDEN"},{status:403,headers:noStore});
  const cookie=staffCookie(config.APP_BASE_URL);
  const secret=request.cookies.get(cookie.name)?.value;
  const pending=authCookie(config.APP_BASE_URL,"mfa");
  const pendingSecret=request.cookies.get(pending.name)?.value;
  let revoked=true;
  if (secret) {
    let actor;
    try {actor=await resolveStaff(secret,config.APPWRITE_STAFF_TEAM_ID);}catch{/* revocation still proceeds */}
    try {await revokeSession(secret);}catch{revoked=false;}
    if (revoked && actor) {
      try {await audit({actorId:actor.userId,action:"staff.logout",resourceType:"staff",resourceId:actor.userId,outcome:"allowed"});}catch{/* never block logout on audit */}
    }
  }
  if(pendingSecret&&pendingSecret!==secret){try{await revokeSession(pendingSecret);}catch{revoked=false;}}
  const result=NextResponse.redirect(new URL(revoked?"/workspace/login?notice=signed-out":"/workspace/login?notice=logout-local",config.APP_BASE_URL),{status:303,headers:noStore});
  result.cookies.set(cookie.name,"",{...cookie.options,expires:new Date(0),maxAge:0});
  for(const kind of ["mfa","challenge","recovery"] as const){const item=authCookie(config.APP_BASE_URL,kind);result.cookies.set(item.name,"",{...item.options,maxAge:0});}
  return result;
}

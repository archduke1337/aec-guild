import {NextResponse} from "next/server";
import {currentPortal,portalKind} from "@/server/portals/session";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
/** Account-only export. Recruitment records and third-party notes are excluded. */
export async function GET(_request:Request,{params}:{params:Promise<{kind:string}>}){
  const kind=portalKind.safeParse((await params).kind);
  if(!kind.success)return NextResponse.json({ok:false},{status:404,headers});
  try{
    const actor=await currentPortal(kind.data);
    if(!actor)return NextResponse.json({ok:false},{status:401,headers});
    if(actor.profile.authUserId!==actor.userId||actor.profile.kind!==kind.data)return NextResponse.json({ok:false},{status:403,headers});
    return NextResponse.json({scope:"account-profile",exportedAt:new Date().toISOString(),account:{email:actor.email,emailVerified:actor.emailVerified,kind:actor.profile.kind,displayName:actor.profile.displayName,headline:actor.profile.headline??null,city:actor.profile.city??null},excluded:"Recruitment records, applications, verification evidence and internal notes are not included in this account-profile export."},{headers:{...headers,"Content-Disposition":'attachment; filename="aec-guild-account.json"'}});
  }catch{return NextResponse.json({ok:false},{status:503,headers});}
}

import {NextResponse} from "next/server";
import {getEvidenceConfig} from "@/config/verification-env";
import {appwriteId} from "@/domains/identity/staff";
import {sameOrigin} from "@/server/auth/cookie";
import {boundedPdf,downloadEvidence,evidenceActor,evidenceError,uploadEvidence} from "@/server/verification/files";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store, max-age=0","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow"};
const fail=(code:string,status:number)=>NextResponse.json({ok:false,code},{status,headers});
type Params={params:Promise<{id:string}>};
export async function POST(request:Request,{params}:Params){
  const cfg=getEvidenceConfig(process.env);if(!cfg)return fail("UNAVAILABLE",503);
  if(!sameOrigin(request.headers.get("origin"),cfg.APP_BASE_URL))return fail("FORBIDDEN",403);
  const id=appwriteId.safeParse((await params).id);if(!id.success)return fail("DENIED",404);
  try{const ctx=await evidenceActor();if(!ctx)return fail("DENIED",404);
    const body=await boundedPdf(request);if(body.kind!=="ok")return fail("INVALID",body.kind==="too_large"?413:400);
    const result=await uploadEvidence(ctx,id.data,body.bytes);
    return NextResponse.json({ok:true,code:result.kind.toUpperCase()},{status:200,headers});
  }catch(e){const {code,status}=evidenceError(e);return fail(code,status);}
}
export async function GET(_request:Request,{params}:Params){
  const id=appwriteId.safeParse((await params).id);if(!id.success||!getEvidenceConfig(process.env))return fail("DENIED",404);
  try{const ctx=await evidenceActor();if(!ctx)return fail("DENIED",404);
    const bytes=await downloadEvidence(ctx,id.data);
    return new Response(new Uint8Array(bytes),{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="verification-evidence.pdf"',"Content-Security-Policy":"default-src 'none'; sandbox"}});
  }catch(e){const {status}=evidenceError(e);return fail(status===503?"UNCONFIRMED":"DENIED",status===503?503:404);}
}

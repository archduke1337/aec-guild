import { NextResponse } from "next/server";
import { getCommercialWriteConfig,getPlacementConfig } from "@/config/commercial-env";
import { currentStaff } from "@/server/auth/session";
import { sameOrigin } from "@/server/auth/cookie";
import { readSmallForm,exactFormFields } from "@/server/security/form";
import { commercialCommand,parseRupees } from "@/domains/commercial/contracts";
import { allowedCommercial,executeCommercial } from "@/server/commercial/commands";
import { allowLogin } from "@/server/security/login-limiter";
import { createRuntimeClient } from "@/server/appwrite/clients";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
export async function POST(request:Request){
  const cfg=getCommercialWriteConfig(process.env),fail=(status:number)=>NextResponse.json({ok:false},{status,headers});
  if(!cfg)return fail(503);if(!sameOrigin(request.headers.get("origin"),cfg.APP_BASE_URL))return fail(403);
  try{
    const session=await currentStaff();if(session.status!=="authenticated")return fail(403);
    const form=await readSmallForm(request);if(!form)return fail(400);
    const base=["op","action","id","revision","reference","amount","attested"],confirm=form.get("action")==="confirm";
    if(!exactFormFields(form,confirm?[...base,"agreementRef","joiningDate"]:base))return fail(400);
    const data=Object.fromEntries(form),amountPaise=parseRupees(data.amount);delete data.amount;
    const command=commercialCommand.safeParse({...data,revision:typeof data.revision==="string"&&/^\d{1,10}$/.test(data.revision)?Number(data.revision):undefined,amountPaise,attested:data.attested==="yes"});
    if(!command.success)return fail(400);
    if(!allowedCommercial(session.actor,command.data.action))return fail(403);
    if(confirm&&!getPlacementConfig(process.env))return fail(503);
    if(!await allowLogin(session.actor.userId,cfg.APPWRITE_LOGIN_RATE_SECRET,"commercial"))return fail(429);
    const result=await executeCommercial(createRuntimeClient(),session.actor,command.data);
    if(result.kind==="denied")return fail(404);
    const path=result.kind==="saved"||result.kind==="replayed"?"/workspace/commercial/"+result.id:confirm?"/workspace/recruitment/"+command.data.id:"/workspace/commercial/"+command.data.id;
    return NextResponse.redirect(new URL(path+"?commercial="+result.kind,cfg.APP_BASE_URL),{status:303,headers});
  }catch{return fail(503);}
}

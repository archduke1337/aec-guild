import { notFound,redirect } from "next/navigation";
import { portalKind,currentPortal } from "@/server/portals/session";
import { PortalAuth } from "@/components/portal-auth";
export const dynamic="force-dynamic";
export const metadata={title:"Sign in",robots:{index:false,follow:false}};
export default async function Page({params,searchParams}:{params:Promise<{kind:string}>;searchParams:Promise<{notice?:string}>}){
  const kind=portalKind.safeParse((await params).kind);if(!kind.success)notFound();
  let actor=null;try{actor=await currentPortal(kind.data);}catch{/* show sign-in */}
  if(actor)redirect("/portal/"+kind.data);
  return <PortalAuth kind={kind.data} notice={(await searchParams).notice}/>;
}

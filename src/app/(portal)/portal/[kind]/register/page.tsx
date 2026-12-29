import { notFound } from "next/navigation";
import { portalKind } from "@/server/portals/session";
import { PortalAuth } from "@/components/portal-auth";
export const dynamic="force-dynamic";
export const metadata={title:"Create account",robots:{index:false,follow:false}};
export default async function Page({params,searchParams}:{params:Promise<{kind:string}>;searchParams:Promise<{notice?:string}>}){
  const kind=portalKind.safeParse((await params).kind);if(!kind.success)notFound();
  return <PortalAuth kind={kind.data} register notice={(await searchParams).notice}/>;
}

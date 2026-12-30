import Link from "next/link";
import { notFound,redirect } from "next/navigation";
import { currentPortal,portalKind } from "@/server/portals/session";
import { getPortalPrivacyConfig } from "@/config/account-governance-env";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { portalConsentState } from "@/server/portals/privacy";
import { portalHistory } from "@/server/portals/recruitment";
export const dynamic="force-dynamic";
export const metadata={title:"Privacy and consent",robots:{index:false,follow:false}};
export default async function Page({params,searchParams}:{params:Promise<{kind:string}>;searchParams:Promise<{notice?:string;cursor?:string}>}){
  const kind=portalKind.safeParse((await params).kind);if(!kind.success)notFound();
  const root="/portal/"+kind.data,actor=await currentPortal(kind.data);if(!actor)redirect(root+"/login");
  const cfg=getPortalPrivacyConfig(process.env),{notice,cursor}=await searchParams;
  let records:{reference:string;title:string;processing:string;marketing:string}[]=[],next:string|null=null,unavailable=false;
  if(cfg)try{
    const db=createRuntimeClient(),history=kind.data==="employer"?await portalHistory(db,actor,cfg.APPWRITE_STAFF_TEAM_ID,cursor):null;
    next=history?.next??null;
    const items=history?history.rows.map(r=>({reference:r.reference,title:r.title})):[{reference:"candidate",title:"Recruitment profile"}];
    records=await Promise.all(items.map(async item=>({...item,processing:await portalConsentState(db,actor,cfg.APPWRITE_STAFF_TEAM_ID,{reference:item.reference,purpose:"processing",confirm:"yes"}),marketing:await portalConsentState(db,actor,cfg.APPWRITE_STAFF_TEAM_ID,{reference:item.reference,purpose:"marketing",confirm:"yes"})})));
  }catch{unavailable=true;}
  return <main className="mx-auto max-w-3xl px-5 py-10"><Link href={root} className="text-sm underline">Back to dashboard</Link><h1 className="mt-5 text-3xl font-semibold">Privacy and consent</h1><p className="mt-3 text-sm text-guild-muted">Manage consent for records linked to your own account. Withdrawing processing restricts further recruitment work; it does not erase records or recall data already disclosed. For deletion, correction or specific employer-introduction or verification consent, contact the privacy team.</p>
  {notice&&<p role="status" className="mt-4 rounded border p-3 text-sm">{notice==="withdrawn"?"Review the current consent status below.":notice==="no-grant"?"No matching consent grant was found.":"Withdrawal not confirmed. Review status or contact support."}</p>}
  {!cfg||unavailable?<p className="mt-6 rounded border p-4">Self-service privacy controls are unavailable. Contact the privacy team for assistance.</p>:<div className="mt-5 space-y-4">{records.filter(r=>r.processing!=="unavailable").map(row=><section key={row.reference} className="rounded-md border bg-white p-4"><h2 className="font-semibold">{row.title}</h2>{row.reference!=="candidate"&&<p className="text-xs text-guild-muted">{row.reference}</p>}{(["processing","marketing"] as const).map(purpose=><div key={purpose} className="mt-4 border-t pt-3"><p className="text-sm font-medium capitalize">{purpose}: {row[purpose]==="none"?"No grant recorded":row[purpose]==="unknown"?"Not confirmed":row[purpose]}</p>{row[purpose]==="active"&&<form method="post" action={"/api/v1"+root+"/privacy"} className="mt-3 space-y-2"><input type="hidden" name="reference" value={row.reference}/><input type="hidden" name="purpose" value={purpose}/><label className="flex gap-2 text-sm"><input required type="checkbox" name="confirm" value="yes"/>I want to withdraw this consent.</label><button className="rounded border px-3 py-2 text-sm font-semibold">Withdraw {purpose} consent</button></form>}</div>)}</section>)}{!records.some(r=>r.processing!=="unavailable")&&<p>No account-linked records to manage.</p>}{next&&<Link prefetch={false} href={root+"/privacy?cursor="+encodeURIComponent(next)} className="underline text-sm">Next page</Link>}</div>}
  <Link href="/contact" className="mt-6 inline-block text-sm underline">Contact AEC Guild</Link></main>;
}

import Link from "next/link";
import { notFound,redirect } from "next/navigation";
import { currentPortal } from "@/server/portals/session";
import { getOrganizationAccessConfig } from "@/config/account-governance-env";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { employerOrganizations } from "@/server/organizations/access";
export const metadata={title:"My organizations",robots:{index:false,follow:false}};
export const dynamic="force-dynamic";
export default async function Page({params}:{params:Promise<{kind:string}>}){
  if((await params).kind!=="employer")notFound();
  const actor=await currentPortal("employer");if(!actor)redirect("/portal/employer/login");
  const cfg=getOrganizationAccessConfig(process.env);
  let rows:Awaited<ReturnType<typeof employerOrganizations>>=[],unavailable=false;
  if(cfg)try{rows=await employerOrganizations(createRuntimeClient(),actor,cfg.APPWRITE_STAFF_TEAM_ID);}catch{unavailable=true;}
  return <main className="mx-auto max-w-3xl px-5 py-10"><Link href="/portal/employer" className="text-sm underline">Back to dashboard</Link><h1 className="mt-5 text-3xl font-semibold">My organizations</h1><p className="mt-3 text-sm text-guild-muted">Only organizations for which AEC Guild has verified your authority are shown. Candidate information is not shared through this page.</p>
  {!cfg||unavailable?<p className="mt-5 rounded border p-4">Organization access is unavailable.</p>:rows.length?<div className="mt-5 space-y-4">{rows.map((row,i)=><section key={row.name+":"+i} className="rounded border bg-white p-4"><h2 className="text-xl font-semibold">{row.name}</h2><ul className="mt-3 divide-y">{row.mandates.map((req,i)=><li key={req.title+":"+i} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{req.title} · {req.openings} opening{req.openings===1?"":"s"}</span><span className="capitalize">{req.status.replaceAll("_"," ")}</span></li>)}</ul>{!row.mandates.length&&<p className="mt-3 text-sm">No shareable mandates.</p>}</section>)}</div>:<p className="mt-5 rounded border p-4">No verified organization memberships. Contact AEC Guild to request review.</p>}
  </main>;
}

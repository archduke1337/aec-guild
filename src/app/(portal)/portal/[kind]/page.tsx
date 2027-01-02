import Link from "next/link";
import { notFound,redirect } from "next/navigation";
import { Button } from "@heroui/react";
import { Wordmark } from "@/components/public-shell";
import { currentPortal,portalKind } from "@/server/portals/session";
import { getPortalIntakeConfig,getPortalReadConfig } from "@/config/portal-env";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { portalCandidate,portalHistory } from "@/server/portals/recruitment";
export const dynamic="force-dynamic";
export const metadata={title:"My dashboard",robots:{index:false,follow:false}};
const field="mt-2 w-full rounded-md border border-guild-control bg-white px-3 py-3";
export default async function Page({params,searchParams}:{params:Promise<{kind:string}>;searchParams:Promise<{notice?:string;cursor?:string}>}){
  const kind=portalKind.safeParse((await params).kind);if(!kind.success)notFound();
  const root="/portal/"+kind.data,actor=await currentPortal(kind.data);
  if(!actor)redirect(root+"/login");
  const candidate=kind.data==="candidate",endpoint="/api/v1"+root,{notice,cursor}=await searchParams,profile=actor.profile;
  const intake=!!getPortalIntakeConfig(process.env),read=getPortalReadConfig(process.env);
  let history:Awaited<ReturnType<typeof portalHistory>>|null=null,registered=false,unavailable=false;
  if(read)try{
    const db=createRuntimeClient();
    if(candidate)registered=!!await portalCandidate(db,actor,read.APPWRITE_STAFF_TEAM_ID);
    history=await portalHistory(db,actor,read.APPWRITE_STAFF_TEAM_ID,cursor);
  }catch{unavailable=true;}
  return <div className="min-h-screen">
    <header className="border-b border-guild-line bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4"><Wordmark/><form method="post" action={endpoint}><input type="hidden" name="step" value="logout"/><Button variant="outline" type="submit">Sign out</Button></form></div></header>
    <main className="mx-auto max-w-6xl px-5 py-10">
      <p className="text-sm font-semibold text-guild-muted">{candidate?"Candidate":"Employer"} dashboard</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Welcome, {profile.displayName}</h1>
      <p className="mt-2 break-all text-sm text-guild-muted">{actor.email} · {actor.emailVerified?"Email verified":"Email not verified"}</p>
      {notice&&<p role="status" className="mt-5 rounded-md border border-guild-line bg-white p-3 text-sm">{notice==="saved"?"Account profile saved.":notice==="application"?"Check the submitted application in your activity.":"Could not save changes."}</p>}
      <div className="mt-8 grid gap-5 lg:grid-cols-[1fr_300px]">
        <div className="space-y-5">
          <section className="rounded-lg border border-guild-line bg-white p-5">
            <h2 className="text-xl font-semibold">{candidate?"Recruitment activity":"Hiring requests"}</h2>
            {unavailable?<p role="alert" className="mt-3 text-sm">Unable to load activity. Please refresh.</p>:!read?<p className="mt-3 text-sm text-guild-muted">Account-linked recruitment is not available yet.</p>:history?.rows.length?<ul className="mt-4 divide-y divide-guild-line">{history.rows.map(row=><li key={row.reference} className="flex flex-wrap items-center justify-between gap-3 py-4"><div className="min-w-0"><p className="break-words font-semibold">{row.title}</p><p className="mt-1 break-all text-xs text-guild-muted">{row.reference} · {new Date(row.createdAt).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})}</p></div><span className="rounded-md bg-guild-soft px-3 py-1 text-sm capitalize">{row.status.replaceAll("_"," ")}</span></li>)}</ul>:<p className="mt-3 text-sm text-guild-muted">No linked {candidate?"recruitment activity":"hiring requests"} yet.</p>}
            {history?.next&&<Link prefetch={false} className="mt-3 inline-block text-sm underline" href={root+"?cursor="+encodeURIComponent(history.next)}>Next page</Link>}
            {cursor&&<Link prefetch={false} className="ml-4 text-sm underline" href={root}>Latest activity</Link>}
          </section>
          <section className="rounded-lg border border-guild-line bg-white p-5">
            <h2 className="text-xl font-semibold">Account profile</h2>
            <p className="mt-2 text-sm text-guild-muted">Your account details do not automatically edit recruitment records already under review.</p>
            <form method="post" action={endpoint} className="mt-5 space-y-4">
              <input type="hidden" name="step" value="save"/>
              <label className="block text-sm font-semibold">Full name<input name="displayName" required maxLength={120} defaultValue={profile.displayName} className={field}/></label>
              <label className="block text-sm font-semibold">{candidate?"Professional headline":"Company name"}<input name="headline" maxLength={120} defaultValue={profile.headline??""} className={field}/></label>
              <label className="block text-sm font-semibold">City<input name="city" maxLength={120} defaultValue={profile.city??""} className={field}/></label>
              <Button type="submit">Save profile</Button>
            </form>
          </section>
        </div>
        <aside className="space-y-4">
          <section className="rounded-lg border border-guild-line bg-white p-5"><h2 className="font-semibold">{candidate?"Find your next role":"Submit a requirement"}</h2>
            {intake&&!unavailable&&(!candidate||!registered)&&<Link href={root+"/intake"} className="mt-4 block rounded-md bg-guild-primary px-4 py-3 text-center text-sm font-semibold text-white">{candidate?"Complete recruitment onboarding":"New hiring request"}</Link>}
            {candidate&&<Link href="/jobs" className="mt-4 block text-sm underline">Browse jobs</Link>}
            {!intake&&<p className="mt-3 text-sm">Recruitment intake is not open yet.</p>}
            {candidate&&registered&&<p className="mt-3 text-sm">Your recruitment profile is linked to this account.</p>}
          </section>
          <section className="rounded-lg border border-guild-line bg-white p-5"><h2 className="font-semibold">Account access</h2><a href={"/api/v1"+root+"/export"} className="mt-3 block text-sm underline">Download account profile (JSON)</a><Link href={root+"/privacy"} className="mt-3 block text-sm underline">Privacy and consent</Link>{!candidate&&<Link href={root+"/organizations"} className="mt-3 block text-sm underline">My organizations</Link>}<p className="mt-2 text-sm text-guild-muted">Email recovery is currently unavailable. No staff-only information is shared here.</p>{!candidate&&<p className="mt-3 text-sm">Only requests submitted through your own account appear here. Verified organization memberships are separate.</p>}</section>
        </aside>
      </div>
    </main>
  </div>;
}

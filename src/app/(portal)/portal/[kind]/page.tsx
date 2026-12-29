import Link from "next/link";
import { notFound,redirect } from "next/navigation";
import { Button } from "@heroui/react";
import { Wordmark } from "@/components/public-shell";
import { currentPortal,portalKind } from "@/server/portals/session";
import { getIntakeConfig } from "@/config/intake-env";
export const dynamic="force-dynamic";
export const metadata={title:"My dashboard",robots:{index:false,follow:false}};
const field="mt-2 w-full rounded-md border border-[#b7c5bd] bg-white px-3 py-3";
export default async function Page({params,searchParams}:{params:Promise<{kind:string}>;searchParams:Promise<{notice?:string}>}){
  const kind=portalKind.safeParse((await params).kind);if(!kind.success)notFound();
  const actor=await currentPortal(kind.data);
  if(!actor)redirect("/portal/"+kind.data+"/login");
  const candidate=kind.data==="candidate",endpoint="/api/v1/portal/"+kind.data,{notice}=await searchParams,profile=actor.profile;
  const intake=!!getIntakeConfig(process.env);
  return <div className="min-h-screen"><header className="border-b border-[#d8dfd8] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4"><Wordmark/><form method="post" action={endpoint}><input type="hidden" name="step" value="logout"/><Button variant="outline" type="submit">Sign out</Button></form></div></header>
  <main className="mx-auto max-w-6xl px-5 py-10"><p className="text-sm font-semibold text-[#566560]">{candidate?"Candidate":"Employer"} dashboard</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Welcome, {profile.displayName}</h1><p className="mt-2 text-sm text-[#566560]">{actor.email} · {actor.emailVerified?"Email verified":"Email not verified"}</p>
  <div className="mt-8 grid gap-5 md:grid-cols-[1fr_300px]"><section className="rounded-lg border border-[#d8dfd8] bg-white p-6"><h2 className="text-xl font-semibold">Your private profile</h2>
  {notice&&<p role="status" className="mt-3 text-sm">{notice==="saved"?"Profile saved.":"Could not save changes."}</p>}
  <form method="post" action={endpoint} className="mt-5 space-y-4"><input type="hidden" name="step" value="save"/><label className="block text-sm font-semibold">Full name<input name="displayName" required maxLength={120} defaultValue={profile.displayName} className={field}/></label><label className="block text-sm font-semibold">{candidate?"Professional headline":"Company name"}<input name="headline" maxLength={120} defaultValue={profile.headline??""} className={field}/></label><label className="block text-sm font-semibold">City<input name="city" maxLength={120} defaultValue={profile.city??""} className={field}/></label><Button type="submit">Save profile</Button></form></section>
  <aside className="space-y-4"><section className="rounded-lg border border-[#d8dfd8] bg-white p-5"><h2 className="font-semibold">{candidate?"Find your next role":"Hiring requirements"}</h2><p className="mt-2 text-sm text-[#566560]">{candidate?"Explore published AEC roles.":"Submit requirements to the recruitment team when intake opens."}</p>{candidate&&<Link href="/jobs" className="mt-4 block text-sm underline">Browse jobs</Link>}{intake?<Link href={candidate?"/professionals/join":"/employers/hire"} className="mt-4 block text-sm underline">{candidate?"Register for recruitment":"Submit hiring requirement"}</Link>:<p className="mt-3 text-sm">Recruitment intake is not open yet.</p>}</section><section className="rounded-lg border border-[#d8dfd8] bg-white p-5"><h2 className="font-semibold">Account access</h2><p className="mt-2 text-sm text-[#566560]">Your account is private. Email verification and recovery are currently optional and unavailable. Staff-only information is never available here.</p><p className="mt-3 text-sm">ATS tracking is not yet linked to this account.</p></section></aside></div></main></div>;
}

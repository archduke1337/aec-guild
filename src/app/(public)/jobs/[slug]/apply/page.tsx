import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@heroui/react";
import { publicJob } from "@/server/jobs/public";
import { getApplicationConfig } from "@/config/jobs-env";
import { getPortalApplicationConfig } from "@/config/portal-env";
import { currentPortal } from "@/server/portals/session";
import { portalCandidate } from "@/server/portals/recruitment";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { IntakeForm } from "@/components/intake-form";
export const dynamic="force-dynamic";
export const metadata={title:"Apply for a job"};
export default async function Page({params,searchParams}:{params:Promise<{slug:string}>;searchParams:Promise<{notice?:string}>}){
  const job=await publicJob((await params).slug);if(!job)notFound();
  const config=getApplicationConfig(process.env),portal=getPortalApplicationConfig(process.env),actor=portal?await currentPortal("candidate"):null;
  const profile=actor&&portal?await portalCandidate(createRuntimeClient(),actor,portal.jobs.teamId):null;
  const {notice}=await searchParams;
  return <section className="mx-auto max-w-5xl px-5 py-12 md:px-10">
    <Link prefetch={false} className="text-sm underline" href={"/jobs/"+job.slug}>Back to opening</Link>
    <h1 className="mt-6 break-words text-4xl font-semibold tracking-tight">Apply — {job.title}</h1>
    <p className="mt-3 text-guild-muted">{job.city} · {actor?"Apply with your account":"No account required"}</p>
    {!config?<p className="mt-6 rounded-md border border-guild-line bg-white p-5">Applications are temporarily closed.</p>:actor&&portal?<section className="mt-8 space-y-4 rounded-lg border border-guild-line bg-white p-6">
      {notice&&<p role="alert" className="text-sm">The application could not be confirmed. Check recruitment eligibility, consent and try again later.</p>}
      {profile?<form action={"/api/v1/portal/candidate/apply/"+job.slug} method="post" className="space-y-4">
        <h2 className="font-semibold">Use your linked recruitment profile</h2>
        <p className="text-sm">This application will appear in your dashboard. It does not create a second candidate profile.</p>
        <p className="text-sm">Read the <a href={config.intake.AEC_CONSENT_POLICY_URL} className="underline" target="_blank" rel="noopener noreferrer">privacy notice</a> before continuing.</p>
        <input type="hidden" name="policyVersion" value={config.intake.AEC_CONSENT_POLICY_VERSION}/>
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="consent" value="yes" required className="mt-1"/>I agree to recruitment processing for this application under the current privacy notice. This is not consent to disclose my profile to the employer.</label>
        <Button type="submit">Submit application</Button>
      </form>:<><p>Complete recruitment onboarding before applying with your account.</p><Link className="underline" href="/portal/candidate/intake">Complete onboarding</Link></>}
      <Link className="block text-sm underline" href="/portal/candidate">My dashboard</Link>
    </section>:<div className="mt-8">{portal&&<p className="mb-4 text-sm"><Link href="/portal/candidate/login" className="underline">Sign in</Link> to use your recruitment profile and track applications.</p>}<IntakeForm key={job.slug} kind="professional" jobSlug={job.slug} policyVersion={config.intake.AEC_CONSENT_POLICY_VERSION} policyUrl={config.intake.AEC_CONSENT_POLICY_URL} siteKey={config.intake.TURNSTILE_SITE_KEY}/></div>}
  </section>;
}

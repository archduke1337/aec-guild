import Link from "next/link";
import { notFound } from "next/navigation";
import { publicJob } from "@/server/jobs/public";
import { getApplicationConfig } from "@/config/jobs-env";
import { IntakeForm } from "@/components/intake-form";
export const dynamic="force-dynamic";
export const metadata={title:"Apply for a job"};
export default async function Page({params}:{params:Promise<{slug:string}>}){
  const job=await publicJob((await params).slug);if(!job)notFound();
  const config=getApplicationConfig(process.env);
  return <section className="mx-auto max-w-5xl px-5 py-12 md:px-10">
    <Link prefetch={false} className="text-sm underline" href={"/jobs/"+job.slug}>Back to opening</Link>
    <h1 className="mt-6 break-words text-4xl font-semibold tracking-tight">Apply — {job.title}</h1><p className="mt-3 text-[#566560]">{job.city} · No account required</p>
    {config?<div className="mt-8"><IntakeForm key={job.slug} kind="professional" jobSlug={job.slug} policyVersion={config.intake.AEC_CONSENT_POLICY_VERSION} policyUrl={config.intake.AEC_CONSENT_POLICY_URL} siteKey={config.intake.TURNSTILE_SITE_KEY}/></div>:<p className="mt-6 rounded-md border border-[#d8dfd8] bg-white p-5">Applications are temporarily closed.</p>}
  </section>;
}

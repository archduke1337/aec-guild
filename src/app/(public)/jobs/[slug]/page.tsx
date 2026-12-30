import Link from "next/link";
import { notFound } from "next/navigation";
import { publicJob } from "@/server/jobs/public";
import { getApplicationConfig } from "@/config/jobs-env";
import { specialisms } from "@/config/specialisms";
export const dynamic="force-dynamic";
export const metadata={title:"Job opening"};
export default async function Page({params}:{params:Promise<{slug:string}>}){
  const job=await publicJob((await params).slug);if(!job)notFound();
  const label=(s:string)=>s.replaceAll("_"," ");
  const date=(s:string)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(s))+" IST";
  return <section className="mx-auto max-w-5xl px-5 py-12 md:px-10">
    <Link prefetch={false} className="text-sm underline" href="/jobs">Back to jobs</Link>
    <p className="mt-8 font-medium text-guild-accent">{specialisms.find(d=>d.slug===job.discipline)?.name}</p>
    <h1 className="mt-3 break-words text-4xl font-semibold tracking-tight md:text-5xl">{job.title}</h1>
    <p className="mt-4 text-lg capitalize text-guild-muted">{job.city} · {label(job.mode)} · {label(job.employmentType)}</p>
    <dl className="mt-6 grid gap-5 rounded-md border border-guild-line bg-white p-5 sm:grid-cols-2">
      {[[ "Relevant experience",job.experienceMin+"–"+job.experienceMax+" months"],["Published",date(job.postedAt)],["Application deadline",date(job.expiresAt)]].map(([k,v])=><div key={k}><dt className="text-sm text-guild-muted">{k}</dt><dd className="mt-1 font-semibold">{v}</dd></div>)}
    </dl>
    <h2 className="mt-8 text-2xl font-semibold">About the role</h2><p className="mt-4 whitespace-pre-wrap break-words leading-relaxed">{job.description}</p>
    <div className="mt-8 border-t border-guild-line pt-6">{getApplicationConfig(process.env)?<><Link prefetch={false} href={"/jobs/"+job.slug+"/apply"} className="inline-block rounded-md bg-guild-primary px-6 py-3 font-semibold text-white">Apply for this role</Link><p className="mt-3 text-sm text-guild-muted">Applications are reviewed privately. No placement or employer introduction is guaranteed.</p></>:<p className="text-sm text-guild-muted">Online applications are not enabled at the moment.</p>}</div>
  </section>;
}

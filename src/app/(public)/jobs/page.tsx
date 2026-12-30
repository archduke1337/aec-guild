import Link from "next/link";
import { CTA } from "@/components/public-shell";
import { parseJobFilters,workModes,employmentTypes } from "@/domains/jobs/contracts";
import { publicJobs } from "@/server/jobs/public";
import { specialisms } from "@/config/specialisms";
export const metadata={title:"Jobs"};
export const dynamic="force-dynamic";
const field="w-full rounded-md border border-guild-control bg-white px-3 py-3 text-base";
const label=(s:string)=>s.replaceAll("_"," ");
const date=(s:string)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(s))+" IST";
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const filters=parseJobFilters(await searchParams),result=filters?await publicJobs(filters):null;
  const valid=filters??{page:1};
  const pageLink=(page:number)=>"/jobs?"+new URLSearchParams(Object.entries({...valid,page}).filter(([,v])=>v!==undefined).map(([k,v])=>[k,String(v)]));
  return <section className="mx-auto max-w-7xl px-5 py-12 md:px-10 md:py-16">
    <h1 className="max-w-4xl text-4xl font-semibold tracking-[-0.045em] md:text-6xl">Your next opportunity.</h1>
    <p className="mt-4 max-w-2xl text-lg text-guild-muted">Browse approved openings across architecture, engineering and construction.</p>
    {result?.kind==="disabled"?<div className="mt-8 rounded-md border border-guild-line bg-white p-6"><p>There are no published vacancies on this preview. We will list actual approved openings when the recruitment backend is configured.</p><div className="mt-5"><CTA href="/professionals">Explore professional services</CTA></div></div>:<>
      <form method="get" action="/jobs" className="mt-8 grid gap-4 rounded-md border border-guild-line bg-white p-5 sm:grid-cols-2 lg:grid-cols-3" aria-label="Filter jobs">
        <label className="space-y-1 text-sm font-medium"><span>Discipline</span><select className={field} name="discipline" defaultValue={valid.discipline??""}><option value="">All disciplines</option>{specialisms.map(d=><option key={d.slug} value={d.slug}>{d.name}</option>)}</select></label>
        <label className="space-y-1 text-sm font-medium"><span>City</span><input className={field} name="city" maxLength={120} defaultValue={valid.city??""} placeholder="e.g. Pune"/></label>
        <label className="space-y-1 text-sm font-medium"><span>Work arrangement</span><select className={field} name="mode" defaultValue={valid.mode??""}><option value="">All arrangements</option>{workModes.map(v=><option key={v} value={v}>{label(v)}</option>)}</select></label>
        <label className="space-y-1 text-sm font-medium"><span>Employment type</span><select className={field} name="employmentType" defaultValue={valid.employmentType??""}><option value="">All types</option>{employmentTypes.map(v=><option key={v} value={v}>{label(v)}</option>)}</select></label>
        <label className="space-y-1 text-sm font-medium"><span>Your experience (months)</span><input className={field} name="experience" type="number" min={0} max={600} step={1} defaultValue={valid.experience??""} placeholder="Any experience"/></label>
        <div className="flex items-end gap-4"><button className="rounded-md bg-guild-primary px-5 py-3 font-semibold text-white" type="submit">Filter jobs</button><Link prefetch={false} className="pb-3 text-sm underline" href="/jobs">Clear</Link></div>
      </form>
      {!filters?<p role="alert" className="mt-5 text-sm">Review the filter values and try again.</p>:result?.kind==="unavailable"?<p role="status" className="mt-6 rounded-md border border-guild-line bg-white p-5">The job board is temporarily unavailable. Please try again later.</p>:result?.rows.length?<div className="mt-8 grid gap-4 md:grid-cols-2">{result.rows.map(j=><article key={j.slug} className="flex flex-col gap-3 rounded-md border border-guild-line bg-white p-5 sm:p-6">
        <p className="text-sm font-medium text-guild-accent">{specialisms.find(d=>d.slug===j.discipline)?.name}</p><h2 className="break-words text-2xl font-semibold tracking-tight"><Link prefetch={false} className="hover:underline" href={"/jobs/"+j.slug}>{j.title}</Link></h2>
        <p className="text-sm capitalize text-guild-muted">{j.city} · {label(j.mode)} · {label(j.employmentType)}</p>
        <p className="text-sm text-guild-muted">Experience: {j.experienceMin}–{j.experienceMax} months</p><p className="line-clamp-2 whitespace-pre-wrap break-words text-sm">{j.description}</p>
        <p className="mt-auto text-xs text-guild-muted">Closes {date(j.expiresAt)}</p><Link prefetch={false} className="mt-2 inline-block self-start font-semibold underline" href={"/jobs/"+j.slug}>View opening</Link>
      </article>)}</div>:<div className="mt-6 rounded-md border border-guild-line bg-white p-5"><h2 className="text-xl font-semibold">No matching openings</h2><p className="mt-2 text-sm text-guild-muted">Try different filters or check back later. Only currently eligible listings are displayed.</p></div>}
      {result?.kind==="ready"&&<nav aria-label="Job pagination" className="mt-6 flex gap-4 text-sm">{result.page>1&&<Link prefetch={false} className="underline" href={pageLink(result.page-1)}>Previous</Link>}{result.hasNext&&<Link prefetch={false} className="underline" href={pageLink(result.page+1)}>Next</Link>}</nav>}
    </>}
  </section>;
}

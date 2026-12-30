import Link from "next/link";
import {notFound} from "next/navigation";
import {listStaffJobs} from "@/server/jobs/views";
import {labelState} from "@/components/recruitment-controls";
export const metadata={title:"Job publishing"};
export default async function Page({searchParams}:{searchParams:Promise<{page?:string}>}){
  const result=await listStaffJobs(Number((await searchParams).page??1));if(!result)notFound();
  return <section><h1 className="text-3xl font-semibold">Job publishing</h1><p className="mt-3 text-sm text-guild-muted">Listings originate from approved hiring mandates. Public visibility requires separate approval and publication.</p>
    <ul className="mt-6 divide-y divide-guild-line rounded-md border border-guild-line bg-white">{result.rows.map(row=><li key={row.id}><Link prefetch={false} className="block p-4 hover:bg-guild-soft" href={"/workspace/jobs/"+row.id}><div className="flex flex-wrap justify-between gap-3"><strong>{row.title}</strong><span className="capitalize text-sm">{labelState(row.status)}</span></div><p className="mt-1 text-sm text-guild-muted">{row.city} · Closes {new Date(row.expiresAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</p></Link></li>)}{!result.rows.length&&<li className="p-4 text-sm">No visible job listings on this page.</li>}</ul>
    <nav aria-label="Job pagination" className="mt-4 flex gap-4 text-sm">{result.page>1&&<Link className="underline" href={"?page="+(result.page-1)}>Previous</Link>}{result.hasNext&&<Link className="underline" href={"?page="+(result.page+1)}>Next</Link>}</nav>
  </section>;
}

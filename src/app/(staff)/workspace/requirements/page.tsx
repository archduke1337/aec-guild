import Link from "next/link";
import { notFound } from "next/navigation";
import { listRequirements } from "@/server/recruitment/views";
import { labelState } from "@/components/recruitment-controls";
export const metadata={title:"Hiring mandates"};
export default async function Page({searchParams}:{searchParams:Promise<{page?:string}>}){
  const result=await listRequirements(Number((await searchParams).page??1));
  if(!result)notFound();
  return <section><h1 className="text-3xl font-semibold tracking-tight">Hiring mandates</h1><p className="mt-2 text-guild-muted">Review qualified requirements, approvals and remaining capacity.</p>
    <div className="mt-5 flex flex-wrap gap-3"><Link prefetch={false} className="text-sm underline" href="/workspace/leads">Employer lead inbox</Link><Link prefetch={false} className="text-sm underline" href="/workspace/recruitment">Candidate pipeline</Link></div>
    {result.rows.length?<ul className="mt-6 divide-y divide-guild-line rounded-md border border-guild-line bg-white">{result.rows.map(row=><li key={row.id}><Link prefetch={false} href={"/workspace/requirements/"+row.id} className="block p-4 hover:bg-guild-soft"><div className="flex flex-wrap justify-between gap-2"><h2 className="font-semibold">{row.title}</h2><span className="capitalize text-sm">{labelState(row.status)}</span></div><p className="mt-1 text-sm text-guild-muted">{row.company} · {row.city} · {row.filled}/{row.openings} filled</p></Link></li>)}</ul>:<p className="mt-6 rounded-md border border-guild-line bg-white p-5 text-sm">No visible hiring mandates on this page. Managers can convert qualified, assigned leads.</p>}
    <nav className="mt-5 flex gap-4 text-sm" aria-label="Mandate pagination">{result.page>1&&<Link prefetch={false} className="underline" href={"?page="+(result.page-1)}>Previous</Link>}{result.hasNext&&<Link prefetch={false} className="underline" href={"?page="+(result.page+1)}>Next</Link>}</nav>
  </section>;
}

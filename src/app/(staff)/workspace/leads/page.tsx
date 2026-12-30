import Link from "next/link";
import { notFound } from "next/navigation";
import { listLeads } from "@/server/repositories/leads";
export const metadata={title:"Employer leads"};
export default async function Page({searchParams}:{searchParams:Promise<{page?:string}>}){
  const raw=(await searchParams).page;
  const page=typeof raw==="string"&&/^\d{1,2}$/.test(raw)?Number(raw):1;
  const result=await listLeads(page);
  if(result.kind==="denied")notFound();
  return <section><h1 className="text-3xl font-semibold tracking-tight">Employer leads</h1><p className="mt-3 text-guild-muted">Review incoming employer requirements within your access scope and active processing consent.</p>
    {result.rows.length?<ul className="mt-6 divide-y divide-guild-line rounded-md border border-guild-line bg-white">{result.rows.map(lead=><li key={lead.id}><Link prefetch={false} className="block p-4 hover:bg-guild-soft" href={"/workspace/leads/"+lead.id}><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{lead.companyName}</p><span className="text-xs capitalize text-guild-muted">{lead.status}</span></div><p className="mt-1 text-sm">{lead.roleTitle} · {lead.city}</p></Link></li>)}</ul>:<p className="mt-6 rounded-md border border-guild-line bg-white p-5 text-sm">No leads on this page within your access scope.</p>}
    <nav className="mt-5 flex gap-4 text-sm" aria-label="Lead pagination">{result.page>1&&<Link prefetch={false} className="underline" href={"/workspace/leads?page="+(result.page-1)}>Previous</Link>}{result.hasNext&&<Link prefetch={false} className="underline" href={"/workspace/leads?page="+(result.page+1)}>Next</Link>}</nav>
  </section>;
}

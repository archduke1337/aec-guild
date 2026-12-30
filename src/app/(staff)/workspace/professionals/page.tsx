import Link from "next/link";
import { notFound } from "next/navigation";
import { listProfessionals } from "@/server/repositories/professionals";
import { specialisms } from "@/config/specialisms";
export const metadata={title:"Candidate registrations"};
export default async function Page({searchParams}:{searchParams:Promise<{page?:string}>}){
  const raw=(await searchParams).page;
  const result=await listProfessionals(typeof raw==="string"&&/^\d{1,2}$/.test(raw)?Number(raw):1);
  if(!result)notFound();
  return <section><h1 className="text-3xl font-semibold tracking-tight">Candidate registrations</h1><p className="mt-3 text-guild-muted">Review candidates within your access scope and with active recruitment processing consent. Registrations are not verified profiles.</p>
    {result.rows.length?<ul className="mt-6 divide-y divide-guild-line rounded-md border border-guild-line bg-white">{result.rows.map(row=><li key={row.id}><Link prefetch={false} href={"/workspace/professionals/"+row.id} className="block p-4 hover:bg-guild-soft"><div className="flex flex-wrap justify-between gap-2"><p className="font-semibold">{row.fullName}</p><span className="text-xs capitalize text-guild-muted">{row.status}</span></div><p className="mt-1 text-sm">{specialisms.find(s=>s.slug===row.discipline)?.name??"Other discipline"} · {row.city} · {row.experienceMonths} months</p></Link></li>)}</ul>:<p className="mt-6 rounded-md border border-guild-line bg-white p-5 text-sm">No candidate registrations on this page within your access scope.</p>}
    <nav aria-label="Candidate pagination" className="mt-5 flex gap-4 text-sm">{result.page>1&&<Link prefetch={false} className="underline" href={"/workspace/professionals?page="+(result.page-1)}>Previous</Link>}{result.hasNext&&<Link prefetch={false} className="underline" href={"/workspace/professionals?page="+(result.page+1)}>Next</Link>}</nav>
  </section>;
}

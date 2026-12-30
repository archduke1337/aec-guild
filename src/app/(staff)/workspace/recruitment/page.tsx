import Link from "next/link";
import { notFound } from "next/navigation";
import { listSubmissions } from "@/server/recruitment/views";
import { submissionStages } from "@/domains/recruitment/contracts";
import { labelState } from "@/components/recruitment-controls";
export const metadata={title:"Recruitment pipeline"};
export default async function Page({searchParams}:{searchParams:Promise<{page?:string;stage?:string}>}){
  const q=await searchParams,stage=submissionStages.find(s=>s===q.stage),result=await listSubmissions(Number(q.page??1),stage);
  if(!result)notFound();
  return <section><h1 className="text-3xl font-semibold tracking-tight">Recruitment pipeline</h1><p className="mt-2 text-guild-muted">Track individual candidate submissions, grouped by mandate and stage.</p>
    <nav aria-label="Pipeline stage" className="mt-5 flex flex-wrap gap-2">{[["","All stages"],...submissionStages.map(s=>[s,labelState(s)])].map(([key,label])=><Link key={key} prefetch={false} aria-current={(stage??"")===key?"page":undefined} className={"rounded-md border px-3 py-2 text-sm capitalize "+((stage??"")===key?"bg-guild-primary text-white":"bg-white border-guild-line")} href={key?"?stage="+key:"/workspace/recruitment"}>{label}</Link>)}</nav>
    {result.rows.length?<ul className="mt-6 divide-y divide-guild-line rounded-md border border-guild-line bg-white">{result.rows.map(row=><li key={row.id}><Link prefetch={false} className="block p-4 hover:bg-guild-soft" href={"/workspace/recruitment/"+row.id}><div className="flex flex-wrap justify-between gap-2"><strong>{row.name}</strong><span className="capitalize text-sm">{labelState(row.stage)}</span></div><p className="mt-1 text-sm text-guild-muted break-words">{row.mandate} · {row.company}</p></Link></li>)}</ul>:<p className="mt-6 rounded-md border border-guild-line bg-white p-5 text-sm">No submissions on this page within your access and consent scope. Link candidates from an active mandate.</p>}
    <nav className="mt-5 flex gap-4 text-sm" aria-label="Pipeline pagination">{result.page>1&&<Link prefetch={false} className="underline" href={"?page="+(result.page-1)+(stage?"&stage="+stage:"")}>Previous</Link>}{result.hasNext&&<Link prefetch={false} className="underline" href={"?page="+(result.page+1)+(stage?"&stage="+stage:"")}>Next</Link>}</nav>
  </section>;
}

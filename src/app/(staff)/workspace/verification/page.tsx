import Link from "next/link";
import {notFound} from "next/navigation";
import {listChecks} from "@/server/verification/views";
import {labelState} from "@/components/recruitment-controls";
export const metadata={title:"Verification checks"};
export default async function Page({searchParams}:{searchParams:Promise<{page?:string}>}){
  const result=await listChecks(Number((await searchParams).page??1));if(!result)notFound();
  return <section><h1 className="text-3xl font-semibold">Verification checks</h1><p className="mt-3 text-sm text-guild-muted">Individual, independently reviewed checks only. No overall verification badge.</p><ul className="mt-6 divide-y divide-guild-line rounded-md border border-guild-line bg-white">{result.rows.map(r=><li key={r.id}><Link prefetch={false} href={"/workspace/verification/"+r.id} className="block p-4 hover:bg-guild-soft"><div className="flex flex-wrap justify-between gap-2"><strong>{r.candidate}</strong><span className="capitalize">{labelState(r.status)}</span></div><p className="mt-1 text-sm capitalize text-guild-muted">{r.type}</p></Link></li>)}{!result.rows.length&&<li className="p-4 text-sm">No visible checks on this page.</li>}</ul><nav aria-label="Check pagination" className="mt-4 flex gap-4 text-sm">{result.page>1&&<Link prefetch={false} className="underline" href={"?page="+(result.page-1)}>Previous</Link>}{result.hasNext&&<Link prefetch={false} className="underline" href={"?page="+(result.page+1)}>Next</Link>}</nav></section>;
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { getIntroductionWithdrawalConfig } from "@/config/recruitment-env";
import { listInquiries } from "@/server/governance/privacy";
export const metadata={title:"Inquiries and privacy"};
export default async function Page({searchParams}:{searchParams:Promise<{page?:string}>}){
  const raw=(await searchParams).page;
  const result=await listInquiries(typeof raw==="string"&&/^\d{1,2}$/.test(raw)?Number(raw):1);
  if(!result)notFound();
  return <section><h1 className="text-3xl font-semibold tracking-tight">Inquiries & privacy</h1><p className="mt-3 text-[#566560]">Manager-only queue for contact, corrections and consent withdrawal. Verify identity before recording a withdrawal.</p>{getIntroductionWithdrawalConfig(process.env)&&<Link prefetch={false} className="mt-4 inline-block rounded-md border border-[#b7c5bd] px-4 py-2 text-sm font-semibold" href="/workspace/privacy/introductions">Employer-specific consent withdrawals</Link>}
    {result.rows.length?<ul className="mt-6 divide-y divide-[#d8dfd8] rounded-md border border-[#d8dfd8] bg-white">{result.rows.map(row=><li key={row.id}><Link prefetch={false} href={"/workspace/privacy/"+row.id} className="block p-4 hover:bg-[#eef1eb]"><div className="flex flex-wrap justify-between gap-2"><p className="font-semibold">{row.name}</p><span className="text-xs capitalize text-[#566560]">{row.status}</span></div><p className="mt-1 text-sm capitalize">{row.category.replaceAll("_"," ")}</p></Link></li>)}</ul>:<p className="mt-6 rounded-md border border-[#d8dfd8] bg-white p-5 text-sm">No inquiries in this access scope.</p>}
    <nav className="mt-5 flex gap-4 text-sm" aria-label="Inquiry pagination">{result.page>1&&<Link prefetch={false} className="underline" href={"/workspace/privacy?page="+(result.page-1)}>Previous</Link>}{result.hasNext&&<Link prefetch={false} className="underline" href={"/workspace/privacy?page="+(result.page+1)}>Next</Link>}</nav>
  </section>;
}

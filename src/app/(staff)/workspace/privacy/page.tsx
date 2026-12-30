import Link from "next/link";
import { notFound } from "next/navigation";
import { getIntroductionWithdrawalConfig } from "@/config/recruitment-env";
import { listInquiries } from "@/server/governance/privacy";
export const metadata={title:"Inquiries and privacy"};
export default async function Page({searchParams}:{searchParams:Promise<{page?:string}>}){
  const raw=(await searchParams).page;
  const result=await listInquiries(typeof raw==="string"&&/^\d{1,2}$/.test(raw)?Number(raw):1);
  if(!result)notFound();
  return <section><h1 className="text-3xl font-semibold tracking-tight">Inquiries & privacy</h1><p className="mt-3 text-guild-muted">Manager-only queue for contact, corrections and consent withdrawal. Verify identity before recording a withdrawal.</p>{getIntroductionWithdrawalConfig(process.env)&&<Link prefetch={false} className="mt-4 inline-block rounded-md border border-guild-control px-4 py-2 text-sm font-semibold" href="/workspace/privacy/introductions">Employer-specific consent withdrawals</Link>}
    {result.rows.length?<ul className="mt-6 divide-y divide-guild-line rounded-md border border-guild-line bg-white">{result.rows.map(row=><li key={row.id}><Link prefetch={false} href={"/workspace/privacy/"+row.id} className="block p-4 hover:bg-guild-soft"><div className="flex flex-wrap justify-between gap-2"><p className="font-semibold">{row.name}</p><span className="text-xs capitalize text-guild-muted">{row.status}</span></div><p className="mt-1 text-sm capitalize">{row.category.replaceAll("_"," ")}</p></Link></li>)}</ul>:<p className="mt-6 rounded-md border border-guild-line bg-white p-5 text-sm">{result.hasNext?"No accessible inquiries on this page. Continue to the next page.":"No inquiries on this page in your access scope."}</p>}
    <nav className="mt-5 flex gap-4 text-sm" aria-label="Inquiry pagination">{result.page>1&&<Link prefetch={false} className="underline" href={"/workspace/privacy?page="+(result.page-1)}>Previous</Link>}{result.hasNext&&<Link prefetch={false} className="underline" href={"/workspace/privacy?page="+(result.page+1)}>Next</Link>}</nav>
  </section>;
}

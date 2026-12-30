import Link from "next/link";
import { notFound } from "next/navigation";
import { listIntroductionWithdrawals } from "@/server/recruitment/views";
import { RecruitmentAction } from "@/components/recruitment-action";
import { reference } from "@/components/recruitment-controls";
export const metadata={title:"Employer-specific consent withdrawals"};
export default async function Page({searchParams}:{searchParams:Promise<{page?:string}>}){
  const raw=(await searchParams).page,result=await listIntroductionWithdrawals(typeof raw==="string"?Number(raw):1);
  if(!result)notFound();
  return <section><Link prefetch={false} className="text-sm underline" href="/workspace/privacy">Back to privacy</Link>
    <h1 className="mt-5 text-3xl font-semibold">Employer-specific consent withdrawals</h1>
    <p className="mt-3 text-sm text-guild-muted">Match an independently verified withdrawal request with the retained submission and consent reference. This view deliberately excludes candidate and employer personal details, even when normal processing consent is absent. Revocation does not change hiring history or recall an external disclosure.</p>
    {result.rows.length?<ul className="mt-6 space-y-4">{result.rows.map(r=><li key={r.id} className="rounded-md border border-guild-line bg-white p-4">
      <h2 className="break-all font-semibold">Submission {r.id}</h2>
      <p className="mt-2 break-all text-sm">Candidate reference {r.professionalId} · Mandate {r.requirementId}</p>
      <p className="mt-2 text-sm capitalize">{r.stage} · {r.status} · expires {new Date(r.expiresAt).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})}</p>
      <div className="mt-4"><RecruitmentAction key={r.id+":"+r.revision} action="revoke_introduction" id={r.id} revision={r.revision} label="Record scoped withdrawal" fields={[reference,{name:"attested",kind:"checkbox",label:"I independently verified this specific withdrawal request and matched the retained references."}]}/></div>
    </li>)}</ul>:<p className="mt-6 text-sm">No revocable introduction grants on this page.</p>}
    <nav className="mt-5 flex gap-4 text-sm" aria-label="Consent pagination">{result.page>1&&<Link prefetch={false} className="underline" href={"/workspace/privacy/introductions?page="+(result.page-1)}>Previous</Link>}{result.hasNext&&<Link prefetch={false} className="underline" href={"/workspace/privacy/introductions?page="+(result.page+1)}>Next</Link>}</nav>
  </section>;
}

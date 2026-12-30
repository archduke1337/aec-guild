import Link from "next/link";
import { notFound } from "next/navigation";
import { getInquiry } from "@/server/governance/privacy";
export const metadata={title:"Inquiry and consent review"};
const notices:Record<string,string>={"inquiry-updated":"Review the current inquiry status below.",withdrawn:"Withdrawal recorded and confirmed. The original grant remains in the append-only application history.",unmatched:"The request does not match an active consent grant. Do not change a record without verified evidence.",unconfirmed:"We could not confirm the change. Review the latest request status before retrying."};
export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{notice?:string}>}){
  const row=await getInquiry((await params).id);
  if(!row)notFound();
  const notice=(await searchParams).notice;
  const fields=[["Name",row.name],["Email",row.email],["Phone",row.phone??"Not provided"],["Category",row.category.replaceAll("_"," ")],["Status",row.status],...(row.relatedRef?[["Original reference",row.relatedRef]]:[]),...(row.privacyPurpose?[["Requested purpose",row.privacyPurpose.replaceAll("_"," ")]]:[])];
  return <section><Link prefetch={false} className="text-sm underline" href="/workspace/privacy">Back to inquiries</Link><h1 className="mt-5 text-3xl font-semibold">Review inquiry</h1>
    {typeof notice==="string"&&Object.hasOwn(notices,notice)&&<p role="status" className="mt-4 rounded-md border border-guild-line bg-white p-4 text-sm">{notice==="withdrawn"&&row.status!=="closed"?notices.unconfirmed:notices[notice]}</p>}
    <dl className="mt-6 grid gap-5 rounded-md border border-guild-line bg-white p-5 sm:grid-cols-2">{fields.map(([name,value])=><div className="min-w-0" key={name}><dt className="text-sm text-guild-muted">{name}</dt><dd className="mt-1 break-words font-semibold">{value}</dd></div>)}<div className="min-w-0 sm:col-span-2"><dt className="text-sm text-guild-muted">Submitted message (unverified)</dt><dd className="mt-1 whitespace-pre-wrap break-words">{row.message}</dd></div></dl>
    {row.category!=="privacy_withdrawal"&&(row.status==="new"||row.status==="in_progress")&&<form action="/api/v1/staff/inquiry" method="post" className="mt-6 space-y-4 rounded-md border border-guild-line bg-white p-5">
      <h2 className="text-xl font-semibold">Inquiry follow-up</h2>
      <input type="hidden" name="requestId" value={row.id}/><input type="hidden" name="current" value={row.status}/><input type="hidden" name="target" value={row.status==="new"?"in_progress":"closed"}/>
      <p className="text-sm text-guild-muted">This changes the internal queue only; it does not send a message to the requestor.</p>
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="attested" value="yes" required className="mt-1 size-5 shrink-0 accent-guild-accent"/><span>{row.status==="new"?"I have reviewed the inquiry and will follow up.":"I have completed the follow-up using the approved communication channel."}</span></label>
      <button type="submit" className="rounded-md bg-guild-primary px-4 py-3 text-sm font-semibold text-white">{row.status==="new"?"Mark in progress":"Close inquiry"}</button>
    </form>}
    {row.category==="privacy_withdrawal"&&<div className="mt-6 rounded-md border border-guild-line bg-white p-5">
      <h2 className="text-xl font-semibold">Consent withdrawal</h2>
      {row.ready?<form method="post" action="/api/v1/staff/consent/withdraw" className="mt-4 space-y-4">
        <input type="hidden" name="requestId" value={row.id}/>
        <p className="text-sm text-guild-muted">An active grant matches this receipt and supplied email. Matching contact details alone do not establish identity. Independently verify the requestor before confirming.</p>
        <label className="block text-sm font-semibold" htmlFor="method">Verified method</label>
        <select name="method" id="method" required defaultValue="" className="w-full rounded-md border border-guild-control bg-white p-3"><option value="" disabled>Select verification method</option><option value="verified_email_control">Verified control of original email</option><option value="verified_offline_contact">Verified offline identity/contact</option></select>
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="attested" required className="mt-1 size-5 shrink-0 accent-guild-accent"/><span>I independently verified the requestor’s identity and authority to withdraw this specific consent. I understand this records an audited withdrawal.</span></label>
        <button type="submit" className="rounded-md bg-guild-primary px-4 py-3 text-sm font-semibold text-white">Record verified withdrawal</button>
      </form>:<p className="mt-3 text-sm text-guild-muted">{row.status==="closed"?"This request is closed. No further change is offered here.":"No eligible active grant was matched. Investigate via the approved privacy procedure; no automatic revocation has occurred."}</p>}
    </div>}
  </section>;
}

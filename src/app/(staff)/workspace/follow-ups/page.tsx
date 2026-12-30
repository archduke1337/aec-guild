import Link from "next/link";
import { notFound } from "next/navigation";
import { listFollowups } from "@/server/recruitment/views";
import { RecruitmentAction } from "@/components/recruitment-action";
import { options,reason } from "@/components/recruitment-controls";
export const metadata={title:"Follow-ups"};
const route:Record<string,string>={employer_lead:"leads",professional:"professionals",hiring_requirement:"requirements",candidate_submission:"recruitment"};
export default async function Page({searchParams}:{searchParams:Promise<{page?:string}>}){
  const result=await listFollowups(Number((await searchParams).page??1));
  if(!result)notFound();
  return <section><h1 className="text-3xl font-semibold tracking-tight">Follow-ups</h1><p className="mt-2 text-guild-muted">Private next actions in due-date order; overdue status is calculated from the actual due time.</p>{result.rows.length?<ul className="mt-6 grid gap-4">{result.rows.map(row=><li key={row.id} className="rounded-md border border-guild-line bg-white p-4"><div className="flex flex-wrap justify-between gap-2"><h2 className="font-semibold break-words">{row.summary}</h2><span className="capitalize text-sm">{row.overdue?"Overdue":row.status}</span></div><p className="mt-2 text-sm text-guild-muted">Due {new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(row.dueAt))} IST</p><Link prefetch={false} className="mt-2 inline-block text-sm underline" href={"/workspace/"+route[row.entityType]+"/"+row.entityId}>Open related record</Link>{row.status==="open"&&<div className="mt-4"><RecruitmentAction key={row.id+":"+row.revision} action="followup_status" id={row.id} revision={row.revision} label="Update follow-up" fields={[{name:"target",label:"Status",kind:"select",options:options(["completed","cancelled"])},reason]}/></div>}</li>)}</ul>:<p className="mt-6 rounded-md border border-guild-line bg-white p-4 text-sm">No visible follow-ups on this page. Create a follow-up from a scoped lead, candidate or mandate.</p>}<nav className="mt-5 flex gap-4 text-sm" aria-label="Follow-up pagination">{result.page>1&&<Link prefetch={false} className="underline" href={"?page="+(result.page-1)}>Previous</Link>}{result.hasNext&&<Link prefetch={false} className="underline" href={"?page="+(result.page+1)}>Next</Link>}</nav></section>;
}

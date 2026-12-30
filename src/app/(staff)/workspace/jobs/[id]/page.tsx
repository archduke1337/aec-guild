import Link from "next/link";
import {notFound} from "next/navigation";
import {getStaffJob} from "@/server/jobs/views";
import {JobAction,jobFields} from "@/components/job-controls";
import {labelState,reason} from "@/components/recruitment-controls";
export const metadata={title:"Job listing"};
export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{page?:string}>}){
  const {id}=await params,j=await getStaffJob(id,Number((await searchParams).page??1));if(!j)notFound();
  const base={id,revision:j.revision};
  return <section><Link prefetch={false} className="text-sm underline" href="/workspace/jobs">Back to job publishing</Link><h1 className="mt-5 break-words text-3xl font-semibold">{j.title}</h1><p className="mt-3 text-sm capitalize">{labelState(j.status)} · {j.publicVisible?"Visible on public board":"Not visible on public board"}</p>
    <div className="mt-3 flex flex-wrap gap-4 text-sm">{j.publicVisible&&<Link className="underline" prefetch={false} href={"/jobs/"+j.slug}>Public listing</Link>}{j.requirementId&&<Link className="underline" prefetch={false} href={"/workspace/requirements/"+j.requirementId}>Hiring mandate</Link>}</div>
    <div className="mt-6 space-y-3 rounded-md border border-guild-line bg-white p-5"><p className="capitalize">{j.city} · {j.mode} · {labelState(j.employmentType)}</p><p>{j.expMin}–{j.expMax} months experience</p><p>Closes {new Date(j.expiresAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</p><h2 className="font-semibold">Public description</h2><p className="whitespace-pre-wrap break-words text-sm">{j.description}</p></div>
    <div className="mt-6 grid gap-4 lg:grid-cols-2">
      {j.canDraft&&j.storedStatus==="draft"&&<><JobAction key={"edit"+j.revision} {...base} action="edit_job" label="Save draft" fields={jobFields(j)}/>{j.expiresFuture&&<JobAction key={"request"+j.revision} {...base} action="request_review" label="Request approval" help="Submit the current public copy for manager review."/>}</>}
      {j.canApprove&&j.storedStatus==="review_requested"&&j.expiresFuture&&<JobAction key={"approve"+j.revision} {...base} action="approve_job" label="Approve exact listing" fields={[{name:"attested",kind:"checkbox",label:"I verified employer authorization, accuracy, and absence of private or misleading information in this public copy."}]}/>}
      {j.canApprove&&["review_requested","approved"].includes(j.storedStatus)&&<JobAction key={"return"+j.revision} {...base} action="return_draft" label="Return to draft" fields={[reason]}/>}
      {j.canPublish&&j.storedStatus==="approved"&&j.approvalCurrent&&j.expiresFuture&&<JobAction key={"publish"+j.revision} {...base} action="publish_job" label="Publish listing" fields={[{name:"attested",kind:"checkbox",label:"I reviewed the approved public copy and attest that it is ready to publish."}]}/>}
      {j.canClose&&["published","approved","review_requested","draft"].includes(j.storedStatus)&&<JobAction key={"close"+j.revision} {...base} action="close_job" label="Close listing" fields={[reason]}/>}
      {j.canApprove&&["closed","expired"].includes(j.status)&&<JobAction key={"reopen"+j.revision} {...base} action="reopen_job" label="Reopen as draft" fields={[reason,{name:"expiresAt",label:"New closing date and time (IST)",kind:"datetime"}]} help="A new approval and publication are required."/>}
    </div>
    {j.canReviewApplications&&<div className="mt-8"><h2 className="text-xl font-semibold">Candidate applications</h2><p className="mt-2 text-sm text-guild-muted">Only scoped, consented candidate records are shown. Applications do not reserve openings.</p><ul className="mt-4 divide-y divide-guild-line rounded-md border border-guild-line bg-white">{j.applications.map(a=><li key={a.id}><Link prefetch={false} className="block p-4 hover:bg-guild-soft" href={"/workspace/jobs/"+id+"/applications/"+a.id}><div className="flex flex-wrap justify-between gap-2"><strong>{a.name}</strong><span className="capitalize text-sm">{labelState(a.status)}{a.atsStage?" · "+labelState(a.atsStage):""}</span></div></Link></li>)}{!j.applications.length&&<li className="p-4 text-sm">No visible applications on this page.</li>}</ul><nav aria-label="Application pagination" className="mt-3 flex gap-4 text-sm">{j.page>1&&<Link className="underline" href={"?page="+(j.page-1)}>Previous</Link>}{j.hasNext&&<Link className="underline" href={"?page="+(j.page+1)}>Next</Link>}</nav></div>}
  </section>;
}

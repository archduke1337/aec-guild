import Link from "next/link";
import {notFound} from "next/navigation";
import {getStaffApplication} from "@/server/jobs/views";
import {JobAction} from "@/components/job-controls";
import {labelState,options,reason} from "@/components/recruitment-controls";
export const metadata={title:"Candidate application"};
export default async function Page({params}:{params:Promise<{id:string;applicationId:string}>}){
  const {id,applicationId}=await params,a=await getStaffApplication(applicationId,id);if(!a)notFound();
  const base={id:a.id,revision:a.revision},reviewable=["received","reviewed"].includes(a.status);
  return <section><Link prefetch={false} className="text-sm underline" href={"/workspace/jobs/"+id}>Back to job listing</Link><h1 className="mt-5 text-3xl font-semibold break-words">{a.name}</h1><p className="mt-3">{a.title}</p><div className="mt-6 space-y-3 rounded-md border border-guild-line bg-white p-5"><p className="capitalize">Application: {labelState(a.status)}</p><p className="capitalize">Candidate record: {labelState(a.candidateStatus)}</p>{a.reason&&<p className="break-words">Review note: {a.reason}</p>}<Link className="underline" prefetch={false} href={"/workspace/professionals/"+a.candidateId}>Scoped candidate record</Link>{a.submissionId&&<p><Link className="underline" prefetch={false} href={"/workspace/recruitment/"+a.submissionId}>Recruitment pipeline · {labelState(a.atsStage??"sourced")}</Link></p>}</div>
    <div className="mt-6 grid gap-4 lg:grid-cols-2">
      {reviewable&&<JobAction key={"review"+a.revision} {...base} action="review_application" label="Review application" fields={[{name:"target",label:"Decision",kind:"select",options:options(a.status==="received"?["reviewed","rejected"]:["rejected"])},reason]}/>}
      {reviewable&&a.manager&&<JobAction key={"withdraw"+a.revision} {...base} action="review_application" label="Record verified withdrawal" fixed={{target:"withdrawn"}} fields={[reason,{name:"attested",kind:"checkbox",label:"I independently verified this candidate's application withdrawal request."}]} help="This records withdrawal of this application only. General or scoped consent requests must be handled through privacy operations."/>}
      {a.canConvert&&<JobAction key={"convert"+a.revision} {...base} action="convert_application" label="Link to recruitment pipeline" fixed={{candidateRevision:a.candidateRevision}} fields={[{name:"attested",kind:"checkbox",label:"I verified this candidate record, duplicate risk and consent; no employer disclosure is authorized by this action."}]} help="Create or link one submission for this mandate. Existing recruitment progress is preserved."/>}
    </div>
  </section>;
}

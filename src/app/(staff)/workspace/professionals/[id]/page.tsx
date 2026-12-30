import Link from "next/link";
import { notFound } from "next/navigation";
import { getProfessional } from "@/server/repositories/professionals";
import { specialisms } from "@/config/specialisms";
import { candidateControls } from "@/server/recruitment/views";
import { RecruitmentAction } from "@/components/recruitment-action";
import { FollowupControl,options,reason } from "@/components/recruitment-controls";
import {candidateChecks} from "@/server/verification/views";
import {checkTypes} from "@/domains/verification/contracts";
export const metadata={title:"Candidate registration"};
export default async function Page({params}:{params:Promise<{id:string}>}){
  const row=await getProfessional((await params).id);
  if(!row)notFound();
  const checks=await candidateChecks(row.id);
  const controls=await candidateControls(row.id);
  const fields=[["Email",row.email],["Phone",row.phone??"Not provided"],["Location",row.city],["Discipline",specialisms.find(s=>s.slug===row.discipline)?.name??"Other discipline"],["Experience",row.experienceMonths+" months"],["Availability",row.availability.replaceAll("_"," ")],["Status",row.status]];
  return <section><Link prefetch={false} className="text-sm underline" href="/workspace/professionals">Back to registrations</Link><h1 className="mt-5 break-words text-3xl font-semibold">{row.fullName}</h1>
    {row.duplicateHint&&<p role="status" className="mt-4 rounded-md border border-guild-warning-line bg-guild-paper p-4 text-sm">Possible duplicate contact details. Review independently before linking or merging records. No profile was overwritten.</p>}
    <dl className="mt-6 grid gap-5 rounded-md border border-guild-line bg-white p-5 sm:grid-cols-2">{fields.map(([name,value])=><div className="min-w-0" key={name}><dt className="text-sm text-guild-muted">{name}</dt><dd className="mt-1 break-words font-semibold">{value}</dd></div>)}{row.portfolioUrl&&<div className="min-w-0 sm:col-span-2"><dt className="text-sm text-guild-muted">Self-reported portfolio</dt><dd className="mt-1 break-all text-sm"><a href={row.portfolioUrl} rel="noopener noreferrer" target="_blank" className="underline">{row.portfolioUrl}</a></dd></div>}</dl>
    <p className="mt-4 text-sm text-guild-muted">Processing consent is active at the time of this request. Separate approval and specific consent are required for employer introductions.</p>
    {checks&&<div className="mt-6 space-y-4"><h2 className="text-xl font-semibold">Individual verification checks</h2><p className="text-sm text-guild-muted">Only specific, current outcomes are shown to recruiting staff. These do not guarantee the whole profile.</p>{checks.rows.length>0&&<ul className="divide-y divide-guild-line rounded-md border border-guild-line bg-white">{checks.rows.map(c=><li className="p-4 capitalize" key={c.id}>{checks.manager?<Link prefetch={false} href={"/workspace/verification/"+c.id} className="underline">{c.type} · {c.status}</Link>:<span>{c.type} · {c.status}</span>}</li>)}</ul>}{checks.canCreate&&checks.verifiers.length>0&&<RecruitmentAction key={"verification"+checks.revision} endpoint="/api/v1/staff/verification" action="create_check" id={row.id} revision={checks.revision} label="Assign verification check" fields={[{name:"type",label:"Specific check type",kind:"select",options:options([...checkTypes])},{name:"assignee",label:"Independent confirmed verifier",kind:"select",options:checks.verifiers.map(s=>({value:s.id,label:s.name}))},{name:"consentRef",label:"Verified candidate consent evidence reference (opaque internal ID)",max:36},{name:"expiresAt",label:"Consent validity ends (IST, maximum 90 days)",kind:"datetime"},{name:"attested",kind:"checkbox",label:"I independently verified specific candidate consent, approved purpose, retention and independent verifier."}]} help="General recruitment consent alone is insufficient."/>}</div>}
    {controls&&<div className="mt-6 space-y-4">
      <h2 className="text-xl font-semibold">Candidate workflow</h2>
      {controls.manager&&controls.assignees.some(s=>s.id!==controls.ownerId)&&<RecruitmentAction key={"assign"+controls.revision} action="assign_candidate" id={row.id} revision={controls.revision} label="Assign candidate" help="Resolve existing open follow-ups before reassigning. Recruiters need both candidate and mandate scope." fields={[{name:"assignee",label:"Confirmed recruitment staff",kind:"select",options:controls.assignees.filter(s=>s.id!==controls.ownerId).map(s=>({value:s.id,label:s.name}))}]}/>}
      {controls.targets.length>0&&<RecruitmentAction key={"status"+controls.revision} action="candidate_status" id={row.id} revision={controls.revision} label="Update candidate status" fields={[{name:"target",label:"New status",kind:"select",options:options(controls.targets)},reason]} help="Active means eligible for internal recruitment review; not a verified profile."/>}
      {controls.ownerId&&!["archived","withdrawn"].includes(controls.status)&&<FollowupControl id={row.id} revision={controls.revision} entityType="professional"/>}
    </div>}
  </section>;
}

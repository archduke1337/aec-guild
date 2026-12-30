import {CommercialForm} from "@/components/commercial-form";
import {getPlacementConfig} from "@/config/commercial-env";
import {caseId} from "@/domains/commercial/contracts";
import {currentStaff} from "@/server/auth/session";
import {createRuntimeClient} from "@/server/appwrite/clients";
import {readCase} from "@/server/commercial/commands";
import {audit} from "@/server/security/audit";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSubmission } from "@/server/recruitment/views";
import { RecruitmentAction } from "@/components/recruitment-action";
import { FollowupControl,labelState,options,reason,reference } from "@/components/recruitment-controls";
export const metadata={title:"Candidate submission"};
const time=(v:string)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(v))+" IST";
export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{commercial?:string}>}){
  const row=await getSubmission((await params).id);
  if(!row)notFound();
  const {id,revision}=row,terminal=["hired","rejected","withdrawn"].includes(row.stage);
  const targets=row.targets.filter(s=>row.introductionEnabled||!["offer","hired"].includes(s));
  const shareValid=row.share?.valid===true;
  const notice=(await searchParams).commercial;
  return <section><Link prefetch={false} className="text-sm underline" href={"/workspace/requirements/"+row.requirementId}>Back to mandate</Link><h1 className="mt-5 break-words text-3xl font-semibold">{row.name}</h1><p className="mt-2 text-guild-muted">{row.title} · {row.company}</p><p className="mt-3 inline-block rounded-md bg-guild-soft px-3 py-2 text-sm font-semibold capitalize">{labelState(row.stage)}</p>
    {typeof notice==="string"&&<p role="status" className="mt-4 rounded-md border border-guild-line bg-white p-3 text-sm">Commercial change was not confirmed. Review current state before retrying.</p>}
    <p className="mt-4 text-sm"><Link prefetch={false} className="underline" href={"/workspace/professionals/"+row.candidateId}>Candidate registration</Link></p>
    {row.screening&&<div className="mt-5 rounded-md border border-guild-line bg-white p-4"><h2 className="font-semibold">Screening summary</h2><p className="mt-2 whitespace-pre-wrap break-words text-sm">{row.screening}</p></div>}
    {row.reason&&<div className="mt-4 rounded-md border border-guild-line bg-white p-4"><h2 className="font-semibold">Outcome reason</h2><p className="mt-2 break-words text-sm">{row.reason}</p></div>}
    {targets.length>0&&<div className="mt-6"><h2 className="mb-3 font-semibold">Stage transition</h2><RecruitmentAction key={"stage"+revision} action="submission_stage" id={id} revision={revision} label="Update stage" fields={[{name:"target",label:"Next stage",kind:"select",options:options(targets)},reason,...(row.stage==="sourced"?[{name:"screening",label:"Screening summary (required for screened)",kind:"textarea" as const,max:512,optional:true}]:[])]} help={row.stage==="offer"?"Hired records count toward mandate openings; this is not a confirmed joining.":"Stage changes are individually audited. No skipping required review."}/></div>}
    <h2 className="mt-8 text-xl font-semibold">Employer-specific consent</h2>
    <p className="mt-2 text-sm text-guild-muted">Recruitment processing consent alone does not permit disclosure. This workflow records independently verified permission and a completed external introduction only; it never transmits a profile.</p>
    {!row.introductionEnabled&&<p className="mt-3 rounded-md border border-guild-line bg-white p-4 text-sm">Introduction and interview recording are disabled until the approved procedure and real staging checks are complete.</p>}
    {row.share&&<p className="mt-3 text-sm">Authorization: <strong>{shareValid?row.share.status:row.share.status==="revoked"?"Revoked":"Expired or unavailable"}</strong> · expires {time(row.share.expiresAt)}</p>}
    {row.manager&&row.introductionEnabled&&row.stage==="shortlisted"&&!row.share&&<div className="mt-4"><RecruitmentAction key={"approve"+revision} action="approve_introduction" id={id} revision={revision} label="Record verified specific consent" fields={[reference,{name:"expiresAt",label:"Consent expiry (IST, within 30 days)",kind:"datetime"},{name:"attested",kind:"checkbox",label:"I independently verified that this candidate expressly agreed to disclose only name, discipline, experience, city and availability to this exact organization for this mandate under the approved notice."}]}/></div>}
    {row.manager&&row.introductionEnabled&&row.stage==="shortlisted"&&shareValid&&row.share?.status==="approved"&&<div className="mt-4"><RecruitmentAction key={"intro"+revision} action="record_introduction" id={id} revision={revision} label="Record completed introduction" fields={[reference,{name:"attested",kind:"checkbox",label:"I confirm the introduction actually occurred through the approved secure process, within the precise consented fields and recipient scope."}]}/></div>}
    {row.manager&&row.share&&row.share.status!=="revoked"&&<div className="mt-4"><RecruitmentAction key={"revoke"+revision} action="revoke_introduction" id={id} revision={revision} label="Record scoped withdrawal" fields={[reference,{name:"attested",kind:"checkbox",label:"I independently verified the candidate’s request to revoke this specific employer introduction consent."}]}/></div>}
    <h2 className="mt-8 text-xl font-semibold">Interviews</h2>
    {row.interviews.length?<ul className="mt-4 space-y-3">{row.interviews.map(i=><li key={i.id} className="rounded-md border border-guild-line bg-white p-4"><div className="flex flex-wrap justify-between gap-2"><strong>{time(i.scheduledAt)}</strong><span className="capitalize text-sm">{i.status}</span></div><p className="mt-2 text-sm capitalize">{labelState(i.format)}</p>{i.outcome&&<p className="mt-2 text-sm break-words">{i.outcome}</p>}{i.status==="scheduled"&&<div className="mt-4"><RecruitmentAction key={i.id+":"+i.revision} action="interview_status" id={i.id} revision={i.revision} label="Record interview outcome" fields={[{name:"target",label:"Outcome",kind:"select",options:options(row.introductionEnabled?["completed","cancelled"]:["cancelled"])},reason]}/></div>}</li>)}</ul>:<p className="mt-3 text-sm text-guild-muted">No interviews recorded.</p>}
    {row.introductionEnabled&&shareValid&&row.share?.status==="shared"&&["introduced","interviewing"].includes(row.stage)&&!row.interviews.some(i=>i.status==="scheduled")&&<div className="mt-4"><RecruitmentAction key={"schedule"+revision} action="schedule_interview" id={id} revision={revision} label="Record confirmed interview" fields={[{name:"scheduledAt",label:"Date and time (IST)",kind:"datetime"},{name:"format",label:"Format",kind:"select",options:options(["video","in_person","phone"])},reference,{name:"attested",kind:"checkbox",label:"I confirmed the interview arrangements with the relevant parties. No invitation will be sent by this form."}]}/></div>}
    {row.manager&&row.stage==="hired"&&row.agreementRef&&getPlacementConfig(process.env)&&<PlacementControl id={id} revision={revision} agreementRef={row.agreementRef}/>}
    {!terminal&&<div className="mt-8"><h2 className="mb-3 text-xl font-semibold">Follow-up</h2><FollowupControl id={id} revision={revision} entityType="candidate_submission"/></div>}
  </section>;
}

async function PlacementControl({id,revision,agreementRef}:{id:string;revision:number;agreementRef:string}){
  const session=await currentStaff();if(session.status!=="authenticated"||!session.actor.roles.includes("manager"))return null;
  const key=caseId(session.actor.teamId,id);
  let row;
  try{
    row=await readCase(createRuntimeClient(),session.actor.teamId,key);
    if(row)await audit({actorId:session.actor.userId,action:"commercial.read",resourceType:"commercial_case",resourceId:key,outcome:"allowed"});
  }catch{return <p role="status" className="mt-5 text-sm">Commercial record is unavailable.</p>;}
  return <div className="mt-8">{row?<Link prefetch={false} className="underline text-sm" href={"/workspace/commercial/"+key}>View confirmed commercial record</Link>:<CommercialForm id={id} revision={revision} action="confirm" agreementRef={agreementRef}/>}</div>;
}

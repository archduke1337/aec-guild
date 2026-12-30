import Link from "next/link";
import { notFound } from "next/navigation";
import { getLead } from "@/server/repositories/leads";
import { leadControls } from "@/server/recruitment/views";
import { RecruitmentAction } from "@/components/recruitment-action";
import { FollowupControl,options,reason } from "@/components/recruitment-controls";
export const metadata={title:"Lead detail"};
export default async function Page({params}:{params:Promise<{id:string}>}){
  const lead=await getLead((await params).id);
  if(!lead)notFound();
  const controls=await leadControls(lead.id);
  const fields=[["Contact",lead.contactName],["Email",lead.email],["Phone",lead.phone],["Role",lead.roleTitle],["Location",lead.city],["Openings",String(lead.openings)],["Urgency",lead.urgency],["Status",lead.status]];
  return <section><Link prefetch={false} href="/workspace/leads" className="text-sm underline">Back to leads</Link><h1 className="mt-5 break-words text-3xl font-semibold tracking-tight">{lead.companyName}</h1><dl className="mt-6 grid gap-5 rounded-md border border-guild-line bg-white p-5 sm:grid-cols-2">{fields.map(([title,value])=><div className="min-w-0" key={title}><dt className="text-sm text-guild-muted">{title}</dt><dd className="mt-1 break-words font-semibold">{value}</dd></div>)}</dl>
    {controls&&<div className="mt-6 space-y-4">
      <h2 className="text-xl font-semibold">Lead workflow</h2>
      {controls.manager&&controls.assignees.some(s=>s.id!==controls.ownerId)&&<RecruitmentAction key={"assign"+controls.revision} action="assign_lead" id={lead.id} revision={controls.revision} label="Assign lead" help="Resolve existing open follow-ups before reassigning." fields={[{name:"assignee",label:"Confirmed recruitment staff",kind:"select",options:controls.assignees.filter(s=>s.id!==controls.ownerId).map(s=>({value:s.id,label:s.name}))}]}/>}
      {controls.targets.length>0&&<RecruitmentAction key={"status"+controls.revision} action="lead_stage" id={lead.id} revision={controls.revision} label="Update lead status" fields={[{name:"target",label:"New status",kind:"select",options:options(controls.targets)},reason]}/>}
      {controls.manager&&controls.ownerId&&controls.status==="qualified"&&<RecruitmentAction key={"convert"+controls.revision} action="convert_lead" id={lead.id} revision={controls.revision} label="Convert to draft mandate" fields={[{name:"attested",kind:"checkbox",label:"I reviewed the employer and checked for existing organization records. Create a separate private organization, contact and draft mandate without merging records."}]}/>}
      {controls.mandateId&&<Link prefetch={false} className="inline-block underline" href={"/workspace/requirements/"+controls.mandateId}>Open converted mandate</Link>}
      {controls.ownerId&&!["converted","closed","spam"].includes(controls.status)&&<FollowupControl id={lead.id} revision={controls.revision} entityType="employer_lead"/>}
    </div>}
  </section>;
}

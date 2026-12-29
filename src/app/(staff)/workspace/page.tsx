import Link from "next/link";
import { redirect } from "next/navigation";
import { currentStaff } from "@/server/auth/session";
import { leadListScope } from "@/server/authorization/lead-scope";
import { authorize } from "@/server/authorization/policy";
import {getVerificationConfig,notificationMonitorEnabled} from "@/config/verification-env";
import {getJobsConfig} from "@/config/jobs-env";
import { getRecruitmentConfig } from "@/config/recruitment-env";
export default async function Page(){
  const session=await currentStaff();
  if(session.status!=="authenticated") redirect("/workspace/login");
  const actor=session.actor;
  const verification=!!getVerificationConfig(process.env)&&actor.roles.some(r=>r==="manager"||r==="verifier");
  const notifications=notificationMonitorEnabled(process.env)&&actor.roles.includes("manager");
  const jobs=!!getJobsConfig(process.env)&&actor.roles.some(r=>["manager","recruiter","publisher"].includes(r));
  return <section><h1 className="text-3xl font-semibold tracking-tight">Welcome, {actor.displayName}</h1><p className="mt-3 text-[#566560]">Your workspace is determined by your current staff membership and permissions.</p>
    <div className="mt-8 grid gap-4 sm:grid-cols-2">
      {leadListScope(actor)&&<Link prefetch={false} href="/workspace/leads" className="rounded-md border border-[#d8dfd8] bg-white p-5 hover:border-[#326052]"><h2 className="font-semibold">Employer leads</h2><p className="mt-2 text-sm text-[#566560]">{actor.roles.includes("manager")?"Review leads in your team.":"Review your assigned leads."}</p></Link>}
      {leadListScope(actor)&&<Link prefetch={false} href="/workspace/professionals" className="rounded-md border border-[#d8dfd8] bg-white p-5 hover:border-[#326052]"><h2 className="font-semibold">Candidate registrations</h2><p className="mt-2 text-sm text-[#566560]">Review scoped registrations with active consent.</p></Link>}
      {leadListScope(actor)&&getRecruitmentConfig(process.env)&&<>{[["Hiring mandates","requirements","Manage approved hiring requirements and capacity."],["Recruitment pipeline","recruitment","Review per-mandate candidate stages and interviews."],["Follow-ups","follow-ups","Review assigned actions and due dates."]].map(([label,path,description])=><Link key={path} prefetch={false} className="rounded-md border border-[#d8dfd8] bg-white p-5 hover:border-[#326052]" href={"/workspace/"+path}><h2 className="font-semibold">{label}</h2><p className="mt-2 text-sm text-[#566560]">{description}</p></Link>)}</>}
      {verification&&<Link prefetch={false} href="/workspace/verification" className="rounded-md border border-[#d8dfd8] bg-white p-5 hover:border-[#326052]"><h2 className="font-semibold">Verification checks</h2><p className="mt-2 text-sm text-[#566560]">Review independent check outcomes.</p></Link>}
      {notifications&&<Link prefetch={false} href="/workspace/notifications" className="rounded-md border border-[#d8dfd8] bg-white p-5 hover:border-[#326052]"><h2 className="font-semibold">Notification delivery</h2><p className="mt-2 text-sm text-[#566560]">Review provider delivery states.</p></Link>}
      {jobs&&<Link prefetch={false} href="/workspace/jobs" className="rounded-md border border-[#d8dfd8] bg-white p-5 hover:border-[#326052]"><h2 className="font-semibold">Job publishing</h2><p className="mt-2 text-sm text-[#566560]">Review job listings and scoped applications.</p></Link>}
      {authorize(actor,"consent.manage",{confirmedTeamAccess:true})&&<Link prefetch={false} href="/workspace/privacy" className="rounded-md border border-[#d8dfd8] bg-white p-5 hover:border-[#326052]"><h2 className="font-semibold">Inquiries & privacy</h2><p className="mt-2 text-sm text-[#566560]">Review requests and verify consent withdrawals.</p></Link>}
      {authorize(actor,"staff.manage")&&<Link prefetch={false} href="/workspace/staff" className="rounded-md border border-[#d8dfd8] bg-white p-5 hover:border-[#326052]"><h2 className="font-semibold">Staff directory</h2><p className="mt-2 text-sm text-[#566560]">Review staff profiles in your team.</p></Link>}
    </div>
    {!leadListScope(actor)&&!authorize(actor,"staff.manage")&&!jobs&&!verification&&!notifications&&<p className="mt-6 rounded-md border border-[#d8dfd8] bg-white p-4 text-sm">No operational modules are available for your current role yet.</p>}
  </section>;
}

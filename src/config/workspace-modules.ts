import {authorize} from "@/server/authorization/policy";
import {leadListScope} from "@/server/authorization/lead-scope";
import type {StaffIdentity} from "@/domains/identity/staff";
import {getCommercialReadConfig} from "./commercial-env";
import {getRecruitmentConfig} from "./recruitment-env";
import {getJobsConfig} from "./jobs-env";
import {getVerificationConfig,notificationMonitorEnabled} from "./verification-env";
/** Presentation capability registry. Service authorization remains mandatory. */
export function workspaceModules(actor:StaffIdentity,env:Record<string,string|undefined>){
  const scoped=!!leadListScope(actor),recruitment=!!getRecruitmentConfig(env),team={confirmedTeamAccess:true};
  return [
    {path:"leads",label:"Employer leads",description:"Review scoped employer requirements.",visible:scoped},
    {path:"professionals",label:"Candidate registrations",description:"Review scoped candidates with active consent.",visible:scoped},
    {path:"requirements",label:"Hiring mandates",description:"Manage approved requirements and capacity.",visible:scoped&&recruitment},
    {path:"recruitment",label:"Recruitment pipeline",description:"Review candidate stages and interviews.",visible:scoped&&recruitment},
    {path:"follow-ups",label:"Follow-ups",description:"Review assigned actions and due dates.",visible:scoped&&recruitment},
    {path:"verification",label:"Verification checks",description:"Review independent check outcomes.",visible:!!getVerificationConfig(env)&&actor.roles.some(r=>r==="manager"||r==="verifier")},
    {path:"notifications",label:"Notification delivery",description:"Review provider delivery states.",visible:notificationMonitorEnabled(env)&&authorize(actor,"notifications.read",team)},
    {path:"jobs",label:"Job publishing",description:"Review job listings and scoped applications.",visible:!!getJobsConfig(env)&&actor.roles.some(r=>["manager","recruiter","publisher"].includes(r))},
    {path:"commercial",label:"Commercial records",description:"Confirmed placements and externally reconciled invoices and receipts.",visible:!!getCommercialReadConfig(env)&&authorize(actor,"commercial.read",team)},
    {path:"privacy",label:"Inquiries & privacy",description:"Review requests and verify consent withdrawals.",visible:authorize(actor,"consent.manage",team)},
    {path:"staff",label:"Staff directory",description:"Manage staff accounts and access.",visible:authorize(actor,"staff.manage")},
    {path:"system",label:"System readiness",description:"Inspect configuration gates and provider read probes.",visible:authorize(actor,"staff.manage")},
  ].filter(m=>m.visible);
}

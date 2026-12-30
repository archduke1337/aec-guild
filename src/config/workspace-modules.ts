import {authorize} from "@/server/authorization/policy";
import {leadListScope} from "@/server/authorization/lead-scope";
import type {StaffIdentity} from "@/domains/identity/staff";
import {getCommercialReadConfig} from "./commercial-env";
import {getRecruitmentConfig} from "./recruitment-env";
import {getJobsConfig} from "./jobs-env";
import {getVerificationConfig,notificationMonitorEnabled} from "./verification-env";
/** Presentation capability registry. Service authorization remains mandatory. */
export function workspaceCapabilities(actor:StaffIdentity,env:Record<string,string|undefined>){
  const scoped=!!leadListScope(actor),recruitment=!!getRecruitmentConfig(env),team={confirmedTeamAccess:true};
  return [
    {path:"leads",label:"Employer leads",description:"Review scoped employer requirements.",permitted:scoped,ready:true},
    {path:"professionals",label:"Candidate registrations",description:"Review scoped candidates with active consent.",permitted:scoped,ready:true},
    {path:"requirements",label:"Hiring mandates",description:"Manage approved requirements and capacity.",permitted:scoped,ready:recruitment},
    {path:"recruitment",label:"Recruitment pipeline",description:"Review candidate stages and interviews.",permitted:scoped,ready:recruitment},
    {path:"follow-ups",label:"Follow-ups",description:"Review assigned actions and due dates.",permitted:scoped,ready:recruitment},
    {path:"verification",label:"Verification checks",description:"Review independent check outcomes.",permitted:actor.active&&actor.roles.some(r=>r==="manager"||r==="verifier"),ready:!!getVerificationConfig(env)},
    {path:"notifications",label:"Notification delivery",description:"Review provider delivery states.",permitted:authorize(actor,"notifications.read",team),ready:notificationMonitorEnabled(env)},
    {path:"jobs",label:"Job publishing",description:"Review job listings and scoped applications.",permitted:actor.active&&actor.roles.some(r=>["manager","recruiter","publisher"].includes(r)),ready:!!getJobsConfig(env)},
    {path:"commercial",label:"Commercial records",description:"Confirmed placements and externally reconciled invoices and receipts.",permitted:authorize(actor,"commercial.read",team),ready:!!getCommercialReadConfig(env)},
    {path:"privacy",label:"Inquiries & privacy",description:"Review requests and verify consent withdrawals.",permitted:authorize(actor,"consent.manage",team),ready:true},
    {path:"staff",label:"Staff directory",description:"Manage staff accounts and access.",permitted:authorize(actor,"staff.manage"),ready:true},
    {path:"system",label:"System readiness",description:"Inspect configuration gates and provider read probes.",permitted:authorize(actor,"staff.manage"),ready:true},
  ].filter(m=>m.permitted);
}

export function workspaceModules(actor:StaffIdentity,env:Record<string,string|undefined>){return workspaceCapabilities(actor,env).filter(m=>m.ready);}

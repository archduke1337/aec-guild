import {describe,it,expect} from "vitest";
import {authorize,staffRoles,type StaffRole,type Action} from "@/server/authorization/policy";
import {canReadLead} from "@/server/authorization/lead-scope";
const actions:Action[]=["workspace.enter","staff.manage","lead.read","lead.update","professional.read","recruitment.manage","recruitment.read","consent.manage","inquiry.read","inquiry.update","evidence.read","verification.complete","candidate.share","job.publish","job.read","job.draft","job.approve","job.close","application.read","application.update","verification.read","verification.assign","verification.review","notifications.read","commercial.read","commercial.confirm","commercial.invoice","commercial.payment"];
const actor=(role:StaffRole)=>({userId:"actor",active:true,roles:[role],teamId:"team",displayName:"Synthetic"});
const scope={confirmedTeamAccess:true,assignedTo:"actor",consentValid:true,employerApproved:true,mandateActive:true,evidenceApproved:true,jobApproved:true,evidenceClass:"verification" as const};
const allowed:Record<StaffRole,Action[]>={
 owner:["workspace.enter","staff.manage"],
 manager:["workspace.enter","lead.read","lead.update","professional.read","recruitment.manage","recruitment.read","consent.manage","inquiry.read","inquiry.update","candidate.share","job.read","job.draft","job.approve","job.close","application.read","application.update","verification.read","verification.assign","notifications.read","commercial.read","commercial.confirm"],
 recruiter:["workspace.enter","lead.read","lead.update","professional.read","recruitment.read","candidate.share","job.read","job.draft","application.read","application.update"],
 verifier:["workspace.enter","evidence.read","verification.complete","verification.read","verification.review"],
 publisher:["workspace.enter","job.publish","job.read","job.close"],
 finance:["workspace.enter","commercial.read","commercial.invoice","commercial.payment"],
};
describe("complete staff action allow/deny matrix",()=>{
 for(const role of staffRoles)it(role+" grants only its explicit permissions",()=>{
  expect(actions.filter(action=>authorize(actor(role),action,scope))).toEqual(actions.filter(action=>allowed[role].includes(action)));
  expect(actions.filter(action=>authorize({...actor(role),active:false},action,scope))).toEqual([]);
  expect(actions.filter(action=>authorize(actor(role),action,{...scope,confirmedTeamAccess:false}))).toEqual(role==="owner"?["workspace.enter","staff.manage"]:["workspace.enter"]);
  expect(canReadLead(actor(role),{teamId:"other",ownerId:"actor"})).toBe(false);
 });
 it("separates assignment, consent, publication and disclosure from role membership",()=>{
  const other={...scope,assignedTo:"other"};
  expect(authorize(actor("recruiter"),"lead.read",other)).toBe(false);
  expect(authorize(actor("verifier"),"verification.review",other)).toBe(false);
  expect(authorize(actor("verifier"),"verification.complete",{...scope,evidenceApproved:false})).toBe(false);
  expect(authorize(actor("manager"),"candidate.share",{...scope,consentValid:false})).toBe(false);
  expect(authorize(actor("manager"),"candidate.share",{...scope,employerApproved:false})).toBe(false);
  expect(authorize(actor("publisher"),"job.publish",{...scope,jobApproved:false})).toBe(false);
  expect(authorize(actor("owner"),"recruitment.manage",scope)).toBe(false);
  expect(authorize({...actor("owner"),roles:["owner","manager"]},"recruitment.manage",scope)).toBe(true);
 });
});

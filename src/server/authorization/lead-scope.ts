import type { StaffIdentity } from "@/domains/identity/staff";
import { authorize } from "./policy";

export type LeadScopeRow = {teamId:string;ownerId?:string|null};

/** Query scope is derived solely from a freshly resolved staff identity. */
export function leadListScope(actor:StaffIdentity) {
  if (!actor.active || !actor.teamId) return null;
  if (actor.roles.includes("manager")) return {teamId:actor.teamId};
  if (actor.roles.includes("recruiter")) return {teamId:actor.teamId,ownerId:actor.userId};
  return null;
}

/** Deny—even for managers—when the row is from another team. */
export function canReadLead(actor:StaffIdentity,row:LeadScopeRow) {
  if (row.teamId!==actor.teamId) return false;
  return authorize(actor,"lead.read",{assignedTo:row.ownerId??undefined,confirmedTeamAccess:true});
}

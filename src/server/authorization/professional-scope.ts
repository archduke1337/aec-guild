import type { StaffIdentity } from "@/domains/identity/staff";
import { leadListScope } from "./lead-scope";
import { authorize } from "./policy";
export const leaderScopeForCandidate=leadListScope;
export function canReviewCandidate(actor:StaffIdentity,row:{teamId:string;ownerId?:string|null}){
  return row.teamId===actor.teamId&&authorize(actor,"professional.read",{confirmedTeamAccess:true,assignedTo:row.ownerId??undefined});
}

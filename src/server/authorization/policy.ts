/**
 * Pure, deliberately small initial authorization policy.
 * The service layer must construct Actor/Scope from Appwrite-backed,
 * authoritative membership and resource records. Never accept them from clients.
 * Not wired to live data yet. All unspecified permissions deny.
 */
export type StaffRole = "owner" | "manager" | "recruiter" | "verifier" | "publisher" | "finance";
export type Actor = { userId: string; active: boolean; roles: ReadonlyArray<StaffRole> };
export type Scope = {
  assignedTo?: string;
  confirmedTeamAccess?: boolean;
  evidenceClass?: "candidate" | "verification";
  consentValid?: boolean;
  employerApproved?: boolean;
  mandateActive?: boolean;
};
export type Action = "staff.manage" | "lead.read" | "lead.update" | "evidence.read" | "verification.complete" | "candidate.share" | "job.publish";

export function authorize(actor: Actor | null, action: Action, scope: Scope = {}): boolean {
  if (!actor?.active || !actor.userId) return false;
  const has = (...roles: StaffRole[]) => roles.some(role => actor.roles.includes(role));
  const assigned = scope.assignedTo === actor.userId;
  const team = scope.confirmedTeamAccess === true;
  const recruitmentScope = (has("recruiter") && assigned) || (has("manager") && team);
  switch (action) {
    case "staff.manage": return has("owner");
    case "lead.read":
    case "lead.update": return recruitmentScope;
    case "evidence.read": return scope.evidenceClass === "verification" ? has("verifier") && assigned : scope.evidenceClass === "candidate" && recruitmentScope;
    case "verification.complete": return has("verifier") && assigned;
    case "candidate.share": return recruitmentScope && scope.consentValid === true && scope.employerApproved === true && scope.mandateActive === true;
    case "job.publish": return has("publisher");
    default: return false;
  }
}

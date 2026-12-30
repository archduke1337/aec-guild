/**
 * Pure, deliberately small initial authorization policy.
 * The service layer must construct Actor/Scope from Appwrite-backed,
 * authoritative membership and resource records. Never accept them from clients.
 * Services derive scope from trusted rows; all unspecified permissions deny.
 */
export const staffRoles = ["owner", "manager", "recruiter", "verifier", "publisher", "finance"] as const;
export type StaffRole = typeof staffRoles[number];
export type Actor = { userId: string; active: boolean; roles: ReadonlyArray<StaffRole> };
export type Scope = {
  assignedTo?: string;
  confirmedTeamAccess?: boolean;
  evidenceClass?: "candidate" | "verification";
  consentValid?: boolean;
  employerApproved?: boolean;
  mandateActive?: boolean;
  evidenceApproved?: boolean;
  jobApproved?: boolean;
};
export type Action = "workspace.enter" | "staff.manage" | "lead.read" | "lead.update" | "professional.read" | "recruitment.manage" | "recruitment.read" | "consent.manage" | "inquiry.read" | "inquiry.update" | "evidence.read" | "verification.complete" | "candidate.share" | "job.publish" | "job.read" | "job.draft" | "job.approve" | "job.close" | "application.read" | "application.update" | "verification.read" | "verification.assign" | "verification.review" | "notifications.read" | "commercial.read" | "commercial.confirm" | "commercial.invoice" | "commercial.payment";

export function authorize(actor: Actor | null, action: Action, scope: Scope = {}): boolean {
  if (!actor?.active || !actor.userId) return false;
  const has = (...roles: StaffRole[]) => roles.some(role => actor.roles.includes(role));
  const assigned = scope.assignedTo === actor.userId;
  const team = scope.confirmedTeamAccess === true;
  const recruitmentScope = team && ((has("recruiter") && assigned) || has("manager"));
  switch (action) {
    case "workspace.enter": return has(...staffRoles);
    case "staff.manage": return has("owner");
    case "recruitment.manage":
    case "consent.manage":
    case "inquiry.read":
    case "inquiry.update": return team && has("manager");
    case "recruitment.read":
    case "professional.read":
    case "lead.read":
    case "lead.update": return recruitmentScope;
    case "evidence.read": return scope.evidenceClass === "verification" ? team && has("verifier") && assigned : scope.evidenceClass === "candidate" && recruitmentScope;
    case "verification.read": return team && (has("manager")||(has("verifier")&&assigned));
    case "verification.assign":
    case "notifications.read": return team && has("manager");
    case "verification.review": return team && has("verifier")&&assigned&&scope.consentValid===true;
    case "verification.complete": return team && has("verifier") && assigned && scope.evidenceApproved === true && scope.consentValid === true;
    case "candidate.share": return recruitmentScope && scope.consentValid === true && scope.employerApproved === true && scope.mandateActive === true;
    case "commercial.read": return team && has("manager","finance");
    case "commercial.confirm": return team && has("manager");
    case "commercial.invoice":
    case "commercial.payment": return team && has("finance");
    case "job.read": return team && (has("publisher") || recruitmentScope);
    case "job.draft":
    case "application.read":
    case "application.update": return recruitmentScope;
    case "job.approve": return team && has("manager");
    case "job.close": return team && (has("manager")||has("publisher"));
    case "job.publish": return team && has("publisher") && scope.jobApproved === true;
    default: return false;
  }
}

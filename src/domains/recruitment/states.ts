export const leadTransitions = {
  new: ["contacted", "closed", "spam"],
  contacted: ["qualified", "closed", "spam"],
  qualified: ["converted", "closed", "spam"],
  converted: [],
  closed: [],
  spam: [],
} as const;
export const submissionTransitions = {
  sourced: ["screened", "rejected", "withdrawn"],
  screened: ["shortlisted", "rejected", "withdrawn"],
  shortlisted: ["introduced", "rejected", "withdrawn"],
  introduced: ["interviewing", "rejected", "withdrawn"],
  interviewing: ["offer", "rejected", "withdrawn"],
  offer: ["hired", "rejected", "withdrawn"],
  hired: [],
  rejected: [],
  withdrawn: [],
} as const;
export type LeadState = keyof typeof leadTransitions;
export type SubmissionState = keyof typeof submissionTransitions;
function allowed<T extends string>(transitions: Readonly<Record<T, readonly string[]>>, from: T, to: T) {
  return transitions[from]?.includes(to) ?? false;
}
export const canTransitionLead = (from: LeadState, to: LeadState) => allowed(leadTransitions, from, to);
export const canTransitionSubmission = (from: SubmissionState, to: SubmissionState) => allowed(submissionTransitions, from, to);

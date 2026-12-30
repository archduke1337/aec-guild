/** Compatibility exports: commands and tests use the same authoritative graph.
 * Dedicated commands (conversion, introduction, scheduling) intentionally
 * aren't ordinary stage transitions.
 */
import { allows, transitions, type LeadStatus, type SubmissionStage } from "./contracts";

export const leadTransitions = transitions.lead;
export const submissionTransitions = transitions.submission;
export type LeadState = LeadStatus;
export type SubmissionState = SubmissionStage;
export const canTransitionLead = (from: LeadState, to: LeadState) => allows("lead", from, to);
export const canTransitionSubmission = (from: SubmissionState, to: SubmissionState) => allows("submission", from, to);

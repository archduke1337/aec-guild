import { describe, expect, it } from "vitest";
import { authorize, type Actor } from "../../src/server/authorization/policy";
import { canTransitionLead, canTransitionSubmission } from "../../src/domains/recruitment/states";
import { employerIntake, professionalIntake } from "../../src/domains/intake/schemas";
import { readRuntimeConfig } from "../../src/config/appwrite-env";

const actor = (roles: Actor["roles"], active = true): Actor => ({ userId: "staff-1", active, roles });
describe("authorization foundation", () => {
  it("denies unauthenticated and disabled staff", () => {
    expect(authorize(null, "staff.manage")).toBe(false);
    expect(authorize(actor(["owner"], false), "staff.manage")).toBe(false);
  });
  it("rejects cross-assignment reads", () => {
    expect(authorize(actor(["recruiter"]), "lead.read", { assignedTo: "staff-2", confirmedTeamAccess: true })).toBe(false);
    expect(authorize(actor(["recruiter"]), "lead.read", { assignedTo: "staff-1", confirmedTeamAccess: true })).toBe(true);
  });
  it("requires validated team scope for managers", () => {
    expect(authorize(actor(["manager"]), "lead.update")).toBe(false);
    expect(authorize(actor(["manager"]), "lead.update", { confirmedTeamAccess: true })).toBe(true);
  });
  it("does not grant blanket owner access to verification", () => {
    expect(authorize(actor(["owner"]), "evidence.read", { evidenceClass: "verification", assignedTo: "staff-1", confirmedTeamAccess: true })).toBe(false);
    expect(authorize(actor(["verifier"]), "evidence.read", { evidenceClass: "verification", assignedTo: "staff-1", confirmedTeamAccess: true })).toBe(true);
    expect(authorize(actor(["verifier"]), "verification.complete", { assignedTo: "staff-2", confirmedTeamAccess: true })).toBe(false);
  });
  it("requires explicit consent, employer approval and active mandate for candidate sharing", () => {
    const scope = { assignedTo: "staff-1", confirmedTeamAccess: true, consentValid: true, employerApproved: true, mandateActive: true };
    expect(authorize(actor(["recruiter"]), "candidate.share", scope)).toBe(true);
    expect(authorize(actor(["recruiter"]), "candidate.share", { ...scope, consentValid: false })).toBe(false);
    expect(authorize(actor(["recruiter"]), "candidate.share", { ...scope, employerApproved: false })).toBe(false);
    expect(authorize(actor(["recruiter"]), "candidate.share", { ...scope, mandateActive: false })).toBe(false);
  });
});
describe("recruitment state transitions", () => {
  it("prevents skipping stages and mutating terminal states", () => {
    expect(canTransitionLead("new", "contacted")).toBe(true);
    expect(canTransitionLead("new", "converted")).toBe(false);
    expect(canTransitionLead("converted", "qualified")).toBe(false);
    expect(canTransitionSubmission("shortlisted", "introduced")).toBe(false);
    expect(canTransitionLead("qualified", "converted")).toBe(false);
    expect(canTransitionSubmission("introduced", "interviewing")).toBe(false);
    expect(canTransitionSubmission("shortlisted", "hired")).toBe(false);
    expect(canTransitionSubmission("hired", "offer")).toBe(false);
  });
});
const common = { email: "test@example.invalid", phone: "+919999999999", city: "Pune", discipline: "bim", consent: true, policyVersion: "draft", idempotencyKey: "302254dc-dfa5-4256-9e20-1ba26a7f8fab" };
describe("intake validation", () => {
  const valid = { ...common, companyName: "Example Test Company", contactName: "Test Person", roleTitle: "BIM Coordinator", openings: 2, urgency: "flexible" };
  it("validates employer data and rejects invalid counts, inverted range and user-supplied fields", () => {
    expect(employerIntake.safeParse(valid).success).toBe(true);
    expect(employerIntake.safeParse({ ...valid, openings: -1 }).success).toBe(false);
    expect(employerIntake.safeParse({ ...valid, experienceMinMonths: 32, experienceMaxMonths: 4 }).success).toBe(false);
    expect(employerIntake.safeParse({ ...valid, ownerId: "someone" }).success).toBe(false);
    expect(employerIntake.safeParse({ ...valid, phone: "))))))))" }).success).toBe(false);
  });
  it("accepts no CV/link, rejects non-consent and unsafe portfolio URL schemes", () => {
    const p = { ...common, fullName: "Test Candidate", experienceMonths: 3, availability: "available_now" };
    expect(professionalIntake.safeParse(p).success).toBe(true);
    expect(professionalIntake.safeParse({ ...p, consent: false }).success).toBe(false);
    expect(professionalIntake.safeParse({ ...p, portfolioUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(professionalIntake.safeParse({ ...p, portfolioUrl: "https://example.invalid" }).success).toBe(true);
  });
});
describe("environment configuration", () => {
  it("fails closed rather than defaulting credentials", () => {
    expect(() => readRuntimeConfig({})).toThrow("Invalid Appwrite configuration");
    expect(() => readRuntimeConfig({ APPWRITE_ENDPOINT: "http://localhost/v1", APPWRITE_RUNTIME_API_KEY: "secret-value" })).toThrow(/APPWRITE_ENDPOINT/);
    try { readRuntimeConfig({ APPWRITE_RUNTIME_API_KEY: "secret-value" }); } catch (error) { expect(String(error)).not.toContain("secret-value"); }
  });
});


it("normalizes the supported trailing slash on a self-hosted Appwrite endpoint",()=>{
  const config=readRuntimeConfig({APPWRITE_ENDPOINT:"https://appwrite.example.invalid/custom/v1/",APPWRITE_PROJECT_ID:"project",APPWRITE_DATABASE_ID:"db",APPWRITE_STAFF_TEAM_ID:"team",APPWRITE_RUNTIME_API_KEY:"synthetic-runtime"});
  expect(config.APPWRITE_ENDPOINT).toBe("https://appwrite.example.invalid/custom/v1");
});

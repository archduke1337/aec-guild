# Implementation status — Phase 3 (v0.4.0)

## Implemented in source
- Phase 0 public site, offline-only PWA; Phase 1 staff SSR auth, MFA/recovery,
  scoped RBAC+ABAC, server-only Appwrite permissions and operational audit.
  Phase 2 employer/candidate/contact guest intake, durable limits and verified
  challenge contract, atomic receipt/consent/audit/outbox, manual withdrawal
  and candidate duplicate hints. Existing protections preserved.
- Phase 3 manager assignment, lead qualification and transactional conversion
  to organization/contact/draft mandate, independent employer legitimacy
  review and approved terms reference, mandate activation/hold/closure.
- Candidate review/activation and unique per-mandate submissions, independent
  stage progression, screening and shortlist, required reason and immutable
  application-level events, manager/recruiter scope and parent consent checks.
- Scoped employer introduction permission, expiry and verified withdrawal,
  manual disclosure and interview scheduling/outcome records, offer and hired
  with atomic single-count capacity; separate release gate, no external sends.
- Private follow-up queue, due date, status transition and actor/revision checks;
  audited command receipts, stable retry keys and conflict handling.
- Migration v3 adds seven private tables (22 total), optional columns and
  indexes for existing tables. No destructive change or server installation.
- Existing self-hosted Appwrite architecture and Vercel target, documented
  routes, source tree, security invariants and operations in
  PHASE_THREE_RECRUITMENT.md. Phase 2 remains documented separately.

## Local verification (28 December 2026)
- Offline schema plan passed: merged v3, 22 private tables.
- ESLint, TypeScript and Next production build passed.
- Vitest: **85 tests passed** (14 files), including real service logic with
  modeled SDK transactions, conflict/retry/rollback, independent candidates
  in two mandates, stale/cross-team/role denial, scoped consent/withdrawal,
  interview/offer prerequisites, simultaneous hire capacity and follow-ups.
- Playwright: **20 checks passed** on desktop/mobile Chromium emulation:
  12 baseline/gating/PWA checks, 4 synthetic intake form checks, 4 staff UI
  checks via a loopback-only HTTPS Appwrite fixture; browser mutations
  intercepted in a test, not committed to real Appwrite. Tests also check
  retry identity, manager/recruiter control visibility and responsive width.
- Real integration smoke scripts exist for staff session, intake transaction,
  and recruitment provider conflict; none run on a real server in this task.

## Pending release gates / deferred
No actual Appwrite endpoint/version/project/credentials, migration on user's
server, verified SDK conflict semantics, MFA/permissions/membership listing,
rate concurrency, actual challenge, Messaging delivery, physical PWA tests,
Vercel deployment or actual user UAT verified. Phase 2 and Phase 3 release flags
default closed; scoped introduction has a separate default-closed flag. No
real data, no server installation, no actual message or introduction sent.

Manual specific consent evidence and scope withdrawal procedures, privacy
approval, retention/deletion, real provider configuration, security assessment,
cleanup and backup/restore remain blockers. Introduction expiry/no renewal
and no global/reopen workflow intentionally conservative. Lead conversion
creates a distinct organization, not an automatic merge; mandate owner fixed
after conversion. Followups must be resolved before reassigning lead/candidate.
Hired does not mean confirmed joining/payment. Public job publishing and job
applications, document upload/scanning, verification, reusable CRM
organizations/merge, full search/reporting, external email/calendar/push,
commercial/billing, and guest portals remain later increments. No production
readiness claim. See PHASE_TWO_INTAKE.md and PHASE_THREE_RECRUITMENT.md.

# Phase 8 — critical audit remediation (30 December 2026)

Scope: source-level corrections to the password-only account pilot, onboarding,
job/application-to-ATS integration, access lifecycle, release diagnostics and
shared authorization/configuration. This is an incremental remediation of the
previous critical codebase audit, not a certification that every finding is
resolved. No production flag, schema, account, data or deployment is changed by
this increment. Keep the existing Appwrite server; do not install another.

## Findings and disposition

| Finding / area | Source remediation | Remaining acceptance |
| --- | --- | --- |
| AEC-02 / AEC-04: detached portal identity and applications | UID-bound onboarding, canonical candidate and authenticated per-job application, separate consent and event history, linked ATS status | Real staged migration and end-to-end provider UAT; legacy guest deduplication/reconciliation |
| AEC-03: employer access | Account-scoped hiring requests and linked mandate status; no candidate data or implicit company-wide access | Verified organization membership, invitation and multi-member org ABAC |
| AEC-09: partial account creation | Private role reservation precedes Auth creation; orphan logins cannot choose a new type; known provider rejection compensated | Reconciliation for ambiguous write, abandoned/reissued staff invitation and rollback |
| AEC-10 / AEC-14: staff administration and role authority | Directory uses confirmed provider memberships, owner-only audited suspend/reactivate, session revocation attempt | Role changes, invitation reissue/recovery, concurrent provider tests |
| AEC-12 / AEC-30: disconnected status and usability | Role chooser, applicant and employer activity, owner-only readiness page | Actual user UAT, privacy request self-service and recovery UX |
| AEC-26: competing transition graphs | Compatibility adapters use canonical command transitions; dedicated conversion/introduction commands required | Provider concurrency acceptance |
| AEC-28: conflicting credentials | Raw single/split-key conflict checked before normalization across intake/auth/evidence | Rotate exposed broad credential and confirm least-privilege runtime scope |
| AEC-34: coupled rate budget / duplicate presentation logic | Separate portal sign-in, save, intake and staff invite purposes; shared workspace capability registry | Rate contention and capacity test on actual isolated Appwrite |

Other audit findings remain open unless individually verified. The prior
production permission-drift containment and synthetic-account cleanup must be
reconciled by the operator. No finance implementation, email delivery,
password recovery, MFA enablement, organization-wide sharing or external
employer candidate disclosure is implied. MFA/SMTP remain deferred at the
owner's explicit request; revisit before sensitive production use.

## Added or changed architecture

- `/portal`: one role chooser; existing separate candidate, employer and staff
  account routes remain. `/portal/[kind]/intake` is authenticated onboarding.
- `POST /api/v1/portal/[kind]/intake`: exact origin, verified session role and
  contact email, strict request and approved policy, Turnstile and durable
  per-account rate limits. Server-derived UID, not a claimed email or role.
- `POST /api/v1/portal/candidate/apply/[slug]`: signed-in canonical candidate,
  binary consent attestation and exact policy version, active consent and
  eligible published job, idempotency, transactional fences and audit. Guest
  application path remains separately gated. Existing guest data is never
  automatically claimed using unverified account email.
- `src/server/portals/recruitment.ts`: explicit workflow and purpose-limited
  status projection; scope by team and UID, validate deterministic relationships,
  restrict withdrawn processing, pagination only after an owned receipt. No
  staff comments, private employer or other candidates' records exposed.
- `src/server/jobs/data.ts`, `src/server/recruitment/data.ts`: staff can see
  candidate projection via an authorized linked application/submission without
  changing the candidate's primary owner; unrelated staff still denied.
- `/workspace/staff`, `POST /api/v1/staff/status`: owner only; no self/owner
  suspension, audit transaction, session revocation after suspension. Disable
  status is enforced on fresh staff resolution even if provider session revoke
  fails. Reactivation never bypasses initial enrollment; legacy verified but
  not enrolled staff may need operator reconciliation instead of the UI.
- `/workspace/system`: owner-only gate inventory and bounded provider reads;
  reports observed checks, not a production readiness certification.
- `src/config/workspace-modules.ts`: role/gate menu and overview share one
  presentation registry. Authorization remains mandatory in services and routes.

## Non-destructive schema v8

`008-portal-recruitment.json` adds optional `portalUserId` columns to
`professionals`, `employer_leads`, `intake_submissions`, optional
`publicJobTitle` to receipts and three `team_portal` indexes. Existing records,
roles and table permissions remain intact. No migration run on production.
`AEC_PORTAL_RECRUITMENT_ENABLED` and
`AEC_PORTAL_RECRUITMENT_STAGING_VERIFIED` default false. Existing intake,
consent, job and application gates still apply. Read-only existing account
activity can remain visible after writes are disabled if staging attestation
and auth remain valid. The existing account-only pilot is unaffected.

## Release checklist (not executed on production)

1. Rotate credential; verify isolated project identity, backup and least
   privilege. Check all table/bucket permissions and direct unauthorized reads.
2. `pnpm appwrite:plan`, read-only migration inventory, reviewed additive v8
   apply on isolated staging, verify schema and migration replay.
3. Exercise actual staff/client sessions, invitation, suspend/reactivate,
   candidate registration and retry, employer request, approved job, signed-in
   apply, stage conversion, consent withdrawal, cross-UID/team denial, provider
   concurrent transaction and permission failures. Clear only synthetic rows
   and sessions with exact IDs. Confirm canonical external origin and auth
   cookies on Vercel (including aliases, mobile and installed PWA).
4. Approve privacy notice and retention/deletion process, validate challenge,
   outbox/monitor and operator escalation. Obtain UAT approval. Only then enable
   the minimum required gates; deploy by explicit approval. Never flip staging
   attestations solely because local mocks passed.

Local verification and exact limitations are recorded in [STATUS](STATUS.md).

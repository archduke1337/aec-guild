# Implementation status — Phase 10 brand and commercial pilot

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

- Phase 4 adds private job drafting, distinct manager approval / publisher
  publication, exact approved copy digest, public filtered dynamic job board,
  server-enforced expiry and active mandate eligibility. Consented applications
  atomically link to Phase 2 records, and reviewed active candidates convert
  into the existing Phase 3 ATS; staff scope and no employer disclosure.
- Additive v4 manifest (22 private tables), optional expiry reconciliation
  operator (read-only plan or explicit project-confirmed apply).
  See [Phase 4 architecture and release checklist](PHASE_FOUR_JOBS.md).

## Phase 3 baseline local verification (28 December 2026)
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
Hired does not mean confirmed joining/payment. Anonymous CV/JD upload, reusable CRM
organizations/merge, full search/reporting, external email/calendar/push,
commercial/billing, and guest portals remain later increments. No production
readiness claim. See PHASE_TWO_INTAKE.md and PHASE_THREE_RECRUITMENT.md.

## Phase 4 local verification (28 December 2026)
- Merged schema v4 offline plan: 22 private tables; jobs 26 columns / 13
  indexes, job_applications 12 columns / 7 indexes. No live migration.
- ESLint and TypeScript checks passed; Next.js production build passed.
- Vitest **99 passed** (16 files), including exact approval/reviewer binding,
  distinct publishing permission, expiry, parent/consent scope, atomic
  application and close race rollback, replay, strict command/API validation
  and ATS linkage.
- Playwright **26 checks passed**: 14 baseline/gates/PWA, 4 intake, 4
  recruitment and 4 Phase 4 desktop/mobile checks. Job browser fixture uses
  loopback-only synthetic SDK reads and intercepted mutations; actual provider
  behavior and real email or production publishing were not verified.
- Optional expiry worker syntax checked; no live execution or scheduling.
- Real staging migration, transaction/index verification, independent staff
  permissions, privacy/consent review and deployment remain release blockers.

## Phase 5 implementation
- Scoped independent verification consent and assignment, review, outcome,
  expiry, correction and withdrawal, precise internally visible results.
- Optional staff-only private evidence reservation/quarantine and authorized
  attachment download, fail-closed scanner adapter using qpdf and ClamAV.
  Scanner binary and actual storage/scan integration not verified; disabled.
- Manager intake notification monitor and safe staff retry eligibility, no
  new external deliveries or push registration.
- Merged v5 additive schema: 23 private tables; verification_checks 21 fields
  / 4 indexes, documents 18 fields / 5 indexes; no live migration.
- New workflow source and runbook: [Phase Five](PHASE_FIVE_VERIFICATION.md).

## Phase 5 local verification (29 December 2026)
- Offline schema v5 plan passed (23 server-only private tables); no migration.
- ESLint, TypeScript and Next.js production build passed.
- Vitest **115 passed** (19 files): scoped consent, verifier separation, expiry,
  withdrawal/correction, evidence reservation and exact-byte recovery, forged
  scan status, route validation, notification retry and existing regressions.
- Playwright **32 passed** in the preceding local run of this phase:
  16 foundation/PWA, 4 intake, 4 recruitment, 4 jobs and 4 verification
  checks across desktop/mobile Chromium. Synthetic loopback SDK reads and
  intercepted browser mutations; no live Appwrite writes. The final scanner
  operator gate hardening does not affect the browser routes.
- Scanner script syntax and missing-configuration apply denial passed.
  Actual qpdf/ClamAV binaries, private bucket and staged provider semantics
  have not been tested. No live notifications, push, physical PWA or deployment.
- Phase 3 terminal introduction withdrawal remains an inherited privacy
  blocker; verification-specific withdrawal is supported even after a check
  ends. See the Phase Five runbook for staging and release limitations.


## Phase 6 source remediation (29 December 2026)
- Security and integration review register: [Phase Six](PHASE_SIX_SECURITY_AUDIT.md).
- Terminal, expired and general-withdrawn employer-specific introduction
  consent now has a manager-only purpose-limited withdrawal route and queue;
  still usable when recruitment processing is suspended with valid auth/schema.
  Normal access stays denied; no change to hiring history or external disclosure.
- Revision fences protect dependent ATS/job state and consent against modeled
  concurrent operations. Server-enforced session age/UID/MFA and strict forms,
  staff-auth prerequisite for intake, restricted CSP, evidence checks, outbox
  policy, offline cache namespace and staging permission smoke improved.
- Schema v6 is additive: 23 private tables, one new team/status index.
  No live migration. Dependency advisory and schema plan CI gates added.
- Actual Appwrite integration, MFA enrollment/provider behavior, scanner,
  delivery, physical PWA, performance/accessibility acceptance and Vercel
  deployment remain pending. All live flags still opt-in/default closed.

## Phase 6 local verification (29 December 2026)
- Final `pnpm check` passed: ESLint, TypeScript, Vitest **126 passed**
  (19 files), and production Next.js build.
- Playwright **36 passed** across desktop/mobile Chromium: 18 foundation/PWA,
  4 intake, 6 recruitment, 4 jobs and 4 verification. This full run preceded
  final endpoint canonicalization and production MFA config hardening.
  The final production build then passed all 6 recruitment checks again using
  the trailing-slash Appwrite endpoint fixture. The first browser launch lacked
  an executable; a temporary test-only Chromium binary resolved it without
  changing project dependencies.
- Full and production-only dependency advisory checks both passed with
  zero reported advisories at the time of the scan.
- Offline schema v6 plan passed (23 private tables); script syntax and missing
  config denial for strict verification and worker apply passed. No live schema,
  Appwrite session, provider messaging, scanner or external data were exercised.
- See the Phase Six audit register for remaining deployment acceptance gates.

## Phase 7 production provisioning (29 December 2026)
- Live HTTPS provider and project API-key authentication verified (Appwrite 2.8.0,
  pinned server SDK 33.1.0). Initially empty dedicated production project:
  created v6 database, 23 tables / 275 columns / 85 indexes, empty staff team and
  three restricted buckets. No production candidate/staff rows or files created.
- Provider enablement drift after successful creation and read prompted
  containment; initial anonymous 200/empty responses were inconclusive.
  Parent DB and three buckets deliberately disabled; all 23 tables subsequently
  verified disabled with row security and no grants. Final read-only probes:
  23 privileged table lists succeeded; 23 anonymous table lists and 3 anonymous
  file lists denied. This proves the observed contained state, not readiness.
- Fresh bootstrap/metadata/lockdown utility uses version-tested bulk schema
  payload and explicit verification; actual blank environment template regression
  fixed (invalid URL refines and optional introduction notice).
- Vercel project import blocked by missing GitHub Login Connection. No deployment;
  staging project/account/keys, authenticated roles/MFA, real workflow transactions,
  actual scanner/provider, backup, UAT and release approval remain blockers.
- Detailed [Phase 7 record](PHASE_SEVEN_PROVISIONING.md).

### Phase 7 local verification
- Final `pnpm check` passed: ESLint, TypeScript, **134 Vitest tests** (21 files)
  and production build. Strengthened malformed-portfolio regression re-run
  passed after the full check.
- First browser run exposed the copied environment template regression. After
  remediation, **36/36 Playwright checks passed** with the populated-but-gated
  local environment: 18 foundation/PWA, 4 intake, 6 recruitment, 4 jobs,
  4 verification (desktop/mobile Chromium and synthetic staging fixtures).
- Independent `appwrite:bootstrap --verify-contained --read-denials` also
  returned exit 0 on the actual production provider after containment.
- Temporary operator credential file removed; no API key, supplied project ID
  or endpoint in tracked diff. Production operator must revoke the shared key.

## Account portal / password-only pilot
- User-approved single server-side service key and optional MFA/SMTP.
- Private v7 schema: portal profiles, staff invitations, operator enrollment.
- Staff activation, role-scoped invitation and real account/profile portals
  added; recruitment intake and portal-to-ATS linking remain gated/deferred.
- Initial local verification: lint, TypeScript, 140 unit tests and Next build
  passed. See [account portals](ACCOUNT_PORTALS.md).

## Phase 8 source remediation (30 December 2026)

See the [critical audit remediation register](PHASE_EIGHT_REMEDIATION.md).
UID-bound candidate/employer onboarding, canonical applications and activity,
owner staff suspension/reactivation, fail-closed role reservation, shared
transition/configuration/presentation rules, isolated rate budgets and owner
readiness checks implemented. Additive schema v8; existing release gates and
new staging/portal write gates remain closed. No live migration, production
data writes, flag updates or deployment. Finance, verified employer membership,
privacy self-service, invitation recovery and actual provider UAT remain open.

### Phase 8 verification
- `pnpm check` passed: ESLint, TypeScript, **161 Vitest tests** (25 files),
  production build. Additional HTTP test added after this build; lint/types
  rerun for the test-only change.
- `pnpm appwrite:plan` passed: additive v8, 25 server-only tables.
- Playwright HTTP-only tests on built server: **4/4 passed** in desktop/mobile
  project configurations, including role chooser links, protected redirects,
  disabled mutation routes, no-store and PWA manifest/offline fallback.
- Interactive Playwright attempt: 2 HTTP checks passed, 18 browser checks
  were blocked at launch because the installed Chromium wrapper points at a
  missing binary. Other interactive suites were not run. No browser UAT or
  live Appwrite staging release is claimed. Existing isolated fixtures remain
  in CI; a usable Chromium installation is needed for the remaining checks.

## Phase 9 — account governance (30 December 2026)

See [Phase 9](PHASE_NINE_ACCOUNT_GOVERNANCE.md) for account-scope consent,
verified employer membership, staff lifecycle locks, invite reservation and
reissue, suspended-only role replacement, and pending operator/production
acceptance. Additive schema v9: 27 private tables; no live changes. New
attestations default false; password-only pilot unchanged.

### Phase 9 verification
- Offline schema v9 inventory passed (27 private tables).
- `pnpm check` passed: 176/176 Vitest tests (27 files), TypeScript, Next.js
  production build. Initial lint reported one unused import; removed it and
  reran lint and types after the final test-only changes.
- 6/6 real HTTP-only Playwright checks against the built local application
  in desktop/mobile project configurations: new privacy and organization
  routes, private redirects, denied invalid route/type, closed mutation routes,
  no-store, role chooser and PWA manifest. Interactive Chromium remains
  unavailable (wrapper points at missing binary); no browser UAT claim.
- Modeled provider tests include canonical consent withdrawal, rollback and
  ambiguous commit, two employer accounts in one approved org versus outsiders,
  revocation and source consent withdrawal, owner-only invite reservation,
  reissue and suspended role changes, exclusive lock contention and failures.
  Actual provider SDK transaction/membership semantics, data permission and
  physical-device tests remain pending. No new production migration, flag
  changes, deployment or live records in this increment.

## Phase 10 — brand, commercial and inquiry remediation (30 December 2026)

See [Phase 10](PHASE_TEN_COMMERCIAL_BRAND.md). User-supplied logo optimized and
used for the homepage, shared wordmark, icon and PWA variants. Shared brand
tokens replace legacy palette throughout public pages, auth and dashboards.
Finance role now has an explicitly staged internal placement/invoice/receipt
register with independent actor approval, exact paise balances and ledger
reconciliation. Inquiry status transitions are manager-only and separate from
privacy withdrawal. Staff directory uses same-team cursor pagination. New
commercial release gates default false; v10 adds two server-only tables
(29 total). No new live migrations, production flags, requests or deployments.

### Phase 10 verification (final source)
- `pnpm appwrite:plan` passed: merged v10, 29 private tables (offline only).
- `pnpm check` passed: ESLint (clean), Next route type generation, strict
  TypeScript, **186/186 Vitest tests in 29 files**, Next.js production build
  (36 static pages generated). Includes 10 new tests for role separation,
  INR amounts, stale and foreign-team denial, duplicate operations/references,
  concurrent receipt conflict, audit rollback, ambiguous acknowledgement,
  ledger integrity, ordinary inquiry status and staff cursor scope.
- **8/8 Playwright HTTP-only checks passed** on the built application under
  desktop/mobile project configurations. Verified both logo references,
  all seven asset endpoints, favicon/apple metadata, manifest and offline
  colors, private route redirects, closed mutation routes and no-store.
- Verified all icon dimensions and sizes locally; total seven brand assets
  109,132 bytes. Calculated main text/button/control contrast documented.
  No full browser visual/accessibility or physical PWA installation claim:
  this executor's Chromium wrapper points to a missing executable.
- Provider transaction/index semantics, IAM, finance and privacy process
  approval, live login/accounts, actual Vercel deployment, schema drift and
  cleanup, key rotation, and all other real staging acceptance remain
  pending. No real money movement or production change was made.

## Phase 11 — actual production account pilot (30 December 2026)

[Release and operator actions](PHASE_ELEVEN_PRODUCTION_ACCOUNT_RELEASE.md).
User-confirmed exact reset verified zero users, staff memberships and rows;
Appwrite 2.8.0 migration applied and verified complete v10 (29 private tables,
empty ACLs and row security, explicit enabled-private policy). Fresh founder
owner + manager account provisioned. Live prior-deployment founder login and
dashboard access verified. New password-only owner-managed staff creation,
retired activation, canonical navigation and per-role release status. Existing
auth-only pilot env is enabled with MFA/recovery off, no anonymous intake
or commercial process gates changed.

- Local release gate: lint, typecheck, 31 unit files (192 tests), production
  build, and all 10 desktop/mobile HTTP-only checks passed.

## Follow-up audit — 1 January 2027

Production deployment dpl_3UYboaTs71LoGMdTBSZbQw7pcycL was rechecked READY.
Public health, all three login pages, logo and favicon returned HTTP 200;
workspace/admin denied anonymous navigation and activation redirected to login.
This is not evidence of authenticated role acceptance. Previous temporary
smoke logs and credentials did not survive workspace restart; final test-user
cleanup cannot be inferred from the earlier test launch.

Current remediation removes obsolete activation-code UI from staff lifecycle
controls and excludes no-op role replacements. The role-change backend still
requires suspended/enrolled staff and owner authorization. Historical internal
invitation primitives remain for schema compatibility. CI now retains browser
diagnostics for seven days and disables Next.js telemetry. Master plan now
explicitly records the approved self-hosted Appwrite and account scope changes.

Outstanding release work, not represented as complete:

| Area | Remaining acceptance or implementation |
| --- | --- |
| Identity | Authenticated smoke for all eight roles; verify exact synthetic cleanup and failed provisioning reconciliation |
| Recruitment/jobs | Actual provider transactions, permissions/concurrency, publishing/expiry and ATS workflow acceptance |
| Privacy | Approved consent text and retention rules; correction/export/deletion and evidence governance |
| Organization access | Authority review, multi-mandate consolidation and membership lifecycle UAT |
| Commercial | Approved correction/credit/replacement policy and accounting integration |
| Operations | Backup/restore rehearsal, scheduled worker execution and notification delivery |
| Browser/PWA | Interactive mobile/desktop and physical-device installation/offline acceptance |

Browser installation failed because the download endpoint was unavailable in
this executor. SMTP and MFA remain intentionally deferred by the owner; these
are not silently enabled as part of audit remediation. Closed business release
gates are not replaced with fabricated approval attestations.

Validation: telemetry-disabled `pnpm check` passed (lint, types, 193 tests in
32 files, production build). All 10 HTTP-only Playwright checks passed against
the final local build. Interactive browser tests remain unverified.

## Dashboard and account workflow increment — 2 January 2027

Staff overview now loads bounded record previews through the existing authorized,
consent-scoped repository functions: leads, candidates, mandates, pipeline,
follow-ups, jobs, verification, commercial and staff directory. Only permitted,
released modules are queried. Each preview links to the existing workflow; it
is not an aggregate count or complete queue. Empty and unavailable states differ,
individual provider failures do not blank the whole dashboard, and a loading
boundary covers slow requests. Unreleased modules still require their gates.

Candidate/employer dashboard includes an authenticated account-profile JSON
export with explicit field projection, attachment response and no-store headers.
It is explicitly not a full recruitment/evidence export. Authenticated consent
withdrawal no longer depends on recruitment read-release attestation, while
its own privacy attestation and auth configuration remain required. Removed
an unreachable invitation-code response from the retired reissue route.

External ATS/accounting and SMTP/MFA remain deferred. Full data correction,
retention/deletion, live all-role acceptance, scheduler/backup verification and
interactive browser/PWA UAT are not completed by this increment.

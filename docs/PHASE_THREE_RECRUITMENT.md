# Phase 3 — Staff CRM and ATS (v0.4.0)

## Scope and decisions

Next.js/HeroUI on Vercel; data/auth/teams remain on your **existing self-hosted
Appwrite server**. No install, upgrade, public permissions, real data, live
migration, provider modification or deployment was performed. Migration 003
is additive: seven private tables and optional columns/indexes on existing
tables. Twenty-two total tables. Verify actual SDK/transaction/index support
on an isolated project on the already-deployed server.

Phase 3 is the internal recruitment workflow, not a public marketplace:
- Manager assigns incoming employer leads and candidates to confirmed
  recruitment staff from live Team membership plus active matching profile.
  Account eligibility is ultimately resolved on actual staff sign-in; stale
  offboarded profiles must be disabled by operator. Confirm manager permission
  to list team membership against real Appwrite.
- Assigned staff can contact/qualify leads and review/activate candidate
  registrations; manager converts a qualified assigned lead to exactly one
  private organization, primary contact and draft mandate, transactionally.
  Conversion does not merge organizations or verify them. Duplicate review is
  explicit operator attestation; a future organization-link/merge workflow is
  separate. Mandate and organization inherit the assigned owner. They cannot
  be freely reassigned after conversion in this increment.
- Manager separately records legitimate employer review and accepted commercial
  terms reference, then approves/activates mandate, holds/resumes or closes it.
  No online billing, fee assumptions, contracts uploaded or fabricated metrics.
- Internal candidate link is unique per mandate+candidate. Each candidate may
  have several independently progressing submissions. Recruiters must have
  both mandate and candidate scope; managers can review their team. A global
  candidate status is never overwritten by a placement or rejected submission.
- Follow-ups are assigned private tasks, with due date and derived overdue
  status, completion/cancellation and audit. Resolve open tasks before changing
  lead/candidate owner. Closed tasks are visible to scoped managers; recruiters
  only see own tasks whose parent is within scope. No automatic reminders sent.
- Explicit separate employer-specific consent workflow (independent gate),
  controlled manual disclosure record, interview appointment/outcome records,
  offer and hired. No actual profile transfer, meeting creation, invitation,
  sharing link, attachment, messaging or external notification.
- Hired is a staff-confirmed hiring outcome, not proof of joining/payment.
  Increment capacity exactly once in the same transaction and mark full
  mandate filled. No modification of historical hires or automatic reopening.

**Deferred:** actual public job publishing/applications, verification evidence,
CV upload/scanning, organization dedup/merge and reusable contacts, mandate
reassignment, re-consent/reopen/corrections to historical outcomes, external
integration/notifications, analytics and retention/erasure tooling. Staff are
not a legal verification service. Scope represents an implementable increment,
not full V1 or production readiness.

## Routes and architecture

| Route | Function |
|---|---|
| /workspace/leads/[id] | Assign, progress, convert, follow-up |
| /workspace/professionals/[id] | Assign, review/active/inactive, follow-up |
| /workspace/requirements | Scoped mandate list, paginated |
| /workspace/requirements/[id] | Organization approval, agreement/mandate status, capacity, candidate linking, submissions |
| /workspace/organizations/[id] | Private organization, related lead and mandate |
| /workspace/recruitment | Stage-filtered submissions, accessible list |
| /workspace/recruitment/[id] | Screening, shortlist, consent, introduction, interviews, offer, hire, follow-up |
| /workspace/follow-ups | Due-date queue, complete/cancel |
| POST /api/v1/staff/recruitment | Strict discriminated command schemas; same origin, bounded JSON |

```text
src/config/recruitment-env.ts               # auth + staging/release gates
src/domains/recruitment/contracts.ts         # commands, state graphs, bounds
src/domains/recruitment/rows.ts              # trusted-provider row schemas
src/server/recruitment/access.ts             # role, scope, membership facts
src/server/recruitment/data.ts               # parent/resource/consent checks
src/server/recruitment/commands.ts           # transactional domain mutations
src/server/recruitment/views.ts              # scoped lists, DTOs, audits
src/components/recruitment-action.tsx        # UI, operation IDs, safe retry
src/components/recruitment-controls.tsx      # shared forms
appwrite/schema/003-phase-three.json         # migration, no data destructive edits
tests/unit/recruitment*.test.ts             # actual service + mocked SDK
tests/e2e-recruitment/                      # manager/recruiter UI tests
tests/fixtures/start-recruitment-test.mjs    # loopback synthetic HTTPS SDK fixture
tests/integration/recruitment-smoke.mjs      # real isolated transaction conflict
```

Every mutation gets a fresh server staff identity, strict command and expected
revision. All parent/resource/consent checks use trusted Appwrite facts read
inside a transaction; ordinary UI or API input cannot set role/team/owner
arbitrarily. Commands stage private rows and an immutable operation receipt +
safe audit event together. HMAC fingerprint binds original payload, operation
ID, team and actor. Identical retry confirms existing operation receipt, changed
payload conflicts. A provider timeout never produces a fake success. Stable
record IDs and unique indexes enforce one conversion per lead and one candidate
per mandate. Update operations increment revision and rely on Appwrite
transaction-conflict behavior for concurrent writers; real staging conflict
tests are a release gate. Reconciliation returns only a generic operation
status, no other staff's data. Revisions and operation IDs are not authorizations.
Forms retain retry keys only in memory.

List queries filter team/owner and recheck returned records/parents, consent
ledger and link integrity before disclosure, then emit minimised DTOs. Each
read is audited; no private cache. Lists are bounded pages of 10 workflow rows
(with independent candidate pages); consent filtering after query means a page
can contain fewer rows and still have a next page. No global unrestricted
search or export. Load-test latency on the actual self-hosted server before
production, as parent checks can create multiple calls per row.

## State machines

```mermaid
flowchart LR
  Lead[New lead] --> Contacted --> Qualified --> Draft[Draft mandate]
  Draft --> Approved --> Active
  Active --> Hold[On hold]
  Hold --> Active
  Active --> Closed
  Active --> Filled
  Active --> Cancelled
  Candidate[Assigned candidate] --> Reviewed --> ActiveCandidate[Active profile]
  ActiveCandidate --> Sourced
  Active --> Sourced
  Sourced --> Screened --> Shortlisted
  Shortlisted --> Consent[Verified specific consent]
  Consent --> Introduced[Recorded introduction]
  Introduced --> Interviewing --> Offer --> Hired
  Hired --> Capacity[Atomic capacity update]
```

Lead closing/spam and submission rejection/withdrawal require reason;
nonterminal stage progression cannot skip gates. Candidate screening requires
a summary. Specific introduction approval only manager, only shortlist with an
active legitimate approved mandate and active candidate. Check both existing
processing grants; the separate employer-introduction consent record is linked
to the **exact requirement** (scopeRef), professional and organization, notice
version and evidence reference. Allowed fields fixed to fullName, discipline,
experienceMonths, city and availability. Contact details, CV, portfolios and
arbitrary fields are excluded; no data transfer from the application. A
manager records verified permission and expiry within 30 days, independently
confirms the actual outside disclosure by approved process, then records it.
Do not interpret a checkbox alone as evidence. No actual employer disclosure
must take place before the approved consent/identity process is verified. A
verified scoped withdrawal appends separate ledger event and revokes share;
global processing withdrawal blocks normal related views/actions. Phase 6 adds a
manager-only minimal metadata queue for independently verified introduction
withdrawal even after expiry, terminal stages or processing suspension. Expired or
revoked/ambiguous grants block progression. Existing external copies cannot
be recalled; use approved off-platform handling and revocation notification
process. New read/action checks deny after revocation; Phase 6 stages revision fences
on the parent consent and mandate dependencies. Verify actual transaction
conflict semantics in staging. No automatic external disclosure is performed.

Interview event records actual confirmed external arrangements, date/time in
IST (stored UTC ISO), format and non-PII reference. One open scheduled interview
per submission; complete only once scheduled time has elapsed, cancel with
reason. Offer requires completed interview and no scheduled interview.
Hired requires offer, active mandate, active applicable grants and remaining
capacity. Expired specific consent cannot be renewed in this increment; resolve
through approved operator process rather than bypass. All role/scoped/stage
rules apply in service independent of route/navigation.

## Existing Appwrite configuration (no installation)

Ensure isolated staging project already configured per APPWRITE_SETUP.md and
PHASE_TWO_INTAKE.md; use exact server HTTPS /v1 endpoint, existing project and
separate runtime/provisioning/auth keys. Take backup of existing staging.
Run offline plan, read-only check, explicit apply, read-only check:

```sh
pnpm appwrite:plan
pnpm appwrite:migrate
pnpm appwrite:migrate --apply --confirm-project=YOUR_ISOLATED_PROJECT_ID
pnpm appwrite:migrate
pnpm test:integration
pnpm test:integration:intake
pnpm test:integration:recruitment
```

No provisioning key in Vercel. The new real provider smoke must use matching
APPWRITE_TEST_PROJECT_ID and APPWRITE_RECRUITMENT_TEST_ONLY=true in ignored
.env.integration; creates a synthetic private mandate row, stages two competing
updates, requires provider conflict, checks capacity and removes only its own
test row. It is not a full UAT run. Do not run against production.

Set server-only AEC_RECRUITMENT_HMAC_SECRET (distinct, stable random 32+
characters). Both AEC_RECRUITMENT_ENABLED and AEC_RECRUITMENT_STAGING_VERIFIED
default false, and working gated staff auth required. Only enable after actual
staging acceptance. Scoped consent/disclosure/interview and post-shortlist
offer/hire steps have separate AEC_INTRODUCTION_VERIFIED=false default and
require AEC_INTRODUCTION_NOTICE_VERSION from approved procedure. Revocation
remains available to authorized manager on existing scoped grant even if
introduction is disabled (provided recruitment remains open). Real privacy,
retention, identity evidence, availability and permitted sharing process must
be approved; never set false attestations or expose customer records.

## Verification / release gates

Run pnpm check, pnpm appwrite:plan, pnpm test:e2e, pnpm test:e2e:intake and
pnpm test:e2e:recruitment. The third browser suite launches a local HTTPS
synthetic Appwrite fixture used through the real SDK for read paths, intercepts
mutations in Playwright and checks staff menus, initial pages and retry UX.
No production auth bypass or fake data fixture route exists in app source.
Unit command tests exercise real services with synthetic transactional models
and provider boundaries. Live concurrency, actual provider permissions,
RBAC/ABAC tests, membership listings, scoped consent accuracy and withdrawal
races, live integration, real user/device UAT and approved process remain
required. Run actual end-to-end staging workflow (manager + recruiter + two
candidate profiles + two mandates with same candidate); check duplicate and
stale mutation conflict, cross-team/role denial, revocation, capacity race,
no PII logs/cache, migration replay; verify backup/rollback. No production
deployment or new server work done in this increment.

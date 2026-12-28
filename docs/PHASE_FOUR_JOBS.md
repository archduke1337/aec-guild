# Phase 4 — job board, publishing and ATS applications

Implementation increment v0.5.0. Vercel hosts Next.js; the existing
self-hosted Appwrite project is the system of record. This phase does not
install, upgrade or deploy Appwrite, run production migrations, or enable live
candidate intake. All routes use server-only SDK access to private tables.

## Workflow
1. A converted employer lead has a legitimate organization, recorded accepted
   terms, active hiring mandate, active hiring-processing consent and capacity.
2. Assigned recruiter or manager creates one job draft per mandate. Public title,
   description, discipline (derived from mandate), city / work arrangement,
   employment type, experience range, and deadline are recorded. Slug is
   immutable; deadline is UTC in storage and shown as IST.
3. Recruiter requests review. Manager approves exact content with explicit
   attestation of authorization, accuracy and no private details. A separate
   publisher account must attest and publish. Manager can return copy to draft;
   edits invalidate approval. No auto-publication. A secret-key digest binds
   all published content, internal parent links and reviewer identity/time to approval.
4. Guests see only approved, published, currently eligible listings; fresh
   parent status, identity, consent, legitimacy, capacity and expiry are
   checked at read. Exact-city, discipline, arrangement, employment type and
   experience filters; 12 rows/page. Invalid or hidden detail returns 404.
5. Guest enters a Phase 2 professional application, required processing consent,
   optional marketing consent and challenge; no account or upload needed.
   Atomic transaction creates independent candidate record, receipt including
   trusted job link, application, ledger event, audit and notification intents.
   Matching contact information is a review hint, not authorization to reuse
   existing records. Receipt replay never creates duplicate rows.
6. Manager / assigned recruiter reviews or rejects the application; manager
   can record independently verified application withdrawal before conversion.
   Candidate profile must be reviewed and active in Phase 3 before linking to
   ATS. Conversion creates/links one deterministic candidate submission per
   mandate and candidate without overwriting an existing nonterminal stage.
   Application becomes progressing, ATS link shows live stage. An application
   does not fill or reserve an opening or authorize employer disclosure.
   Separate scoped introduction permission remains mandatory.
7. Manager/publisher can close; manager may reopen closed/expired as draft
   with new deadline (maximum 90 days) and repeat approvals. Request-time
   expiry blocks detail and submissions at the deadline, even if no worker
   ran. Filled or held mandates/withdrawn employer consent hide listings.
   Already accepted applications may be reviewed after listing closure;
   conversion still requires active mandate and candidate processing consent.

## Access matrix

| Capability | Guest | Assigned recruiter | Manager | Publisher |
|---|---|---|---|---|
| Public approved live job | yes | yes | yes | yes |
| Submitted application | own receipt only | scope | team | no |
| Draft/edit/request review | no | scope | team | no |
| Approve or return draft | no | no | team | no |
| Publish exact approval | no | no | only with publisher role and different reviewer | team |
| Close | no | no | team | team |
| Reopen as draft | no | no | team | no |
| Application review / ATS conversion | no | scope | team | no |
| Verify pre-ATS application withdrawal | no | no | team | no |

Owner/finance/verifier alone do not gain job operational access.
Multiple roles are evaluated explicitly; publisher without recruiting role never
reads candidate rows. Parent ownership, team, linked receipt and grants must
match at each protected read; no caller-supplied job, team, status or owner
attributes are accepted at public submission. Editorial descriptions are plain
text; common phone/email/URL patterns are rejected, but human review is
mandatory. Employer display names and contact/ATS identifiers excluded from the
public DTO. Previously downloaded public content cannot be revoked from a visitor.

## Architecture / file structure

| Path | Responsibility |
|---|---|
| `appwrite/schema/004-phase-four.json` | Additive job and application columns, query indexes; existing private tables |
| `src/config/jobs-env.ts` | Closed-by-default feature, staging, public and application gates |
| `src/domains/jobs/{contracts,rows,policy}.ts` | Strict validation, state/approval, public projection |
| `src/server/jobs/data.ts` | Team/owner/parent/consent policies, purpose-limited queries |
| `src/server/jobs/commands.ts` | Transactional staff commands, revision/receipt/audit, ATS link |
| `src/server/jobs/apply.ts` | Trusted application transaction and idempotent intake |
| `src/server/jobs/public.ts` | Fresh public board/detail queries |
| `src/server/jobs/views.ts` | Staff editorial views and scoped application queue |
| `src/app/(public)/jobs/` | Dynamic board, details, apply form |
| `src/app/(staff)/workspace/jobs/` | Authenticated review, publishing and applications |
| `src/app/api/v1/jobs/[slug]/apply/route.ts` | Bounded, same-origin POST + job challenge/rate limit |
| `src/app/api/v1/staff/jobs/route.ts` | Authenticated validated command API |
| `src/components/job-controls.tsx` | Reusable staff forms integrated with mandate detail |
| `scripts/expire-jobs.mjs` | Optional operator-only expiry reconciliation |
| `tests/unit/jobs*.test.ts`, `tests/e2e-jobs/` | Transaction models, strict boundary and UI verification |

Data: employer leads → organizations/mandates → jobs → applications →
professionals + intake receipts → existing candidate submissions → interviews
and recruitment events. Consent, audit and notification outbox remain private.
No separate external ATS vendor; this integrates with the existing Phase 3 ATS.

## Consistency and migration
The job row is touched by submission (applicationRevision) and editorial
commands (revision) to fence closes/relist; mandate and employer lead revisions
are touched to fence capacity/state and consent changes. Verified processing
withdrawal also increments the subject revision in the same transaction.
Conversion fences candidate processing withdrawal via candidate revision. Staff
commands use UUID operation receipt and HMAC; identical retries replay, changed
payload conflicts. Candidate receipt fingerprints also bind job slug.
Always refresh stale editorial/mandate revisions. Scope changes may conceal
historical applications to former owners. Appwrite transaction conflict behavior
must be tested with actual provider; the final application clock check occurs
before commit RPC (network latency may extend commit beyond deadline).
Malformed/legacy rows do not become public; no automatic backfill or
destructive migration. Schema plan uses merged v1–v4, 22 private tables.

## Existing Appwrite and Vercel setup
1. Follow [APPWRITE_SETUP](APPWRITE_SETUP.md) in a distinct staging project on
   your existing Appwrite instance. Keep all deployment feature gates false.
2. Run `pnpm appwrite:plan`, `pnpm appwrite:migrate` (read-only), review inventory,
   then run `pnpm appwrite:migrate --apply --confirm-project=YOUR_STAGING_PROJECT_ID`
   under approved operator credentials only. Rerun read-only. No row deletion.
3. Verify separate manager, recruiter and publisher memberships/profiles and
   actual SDK transactions, table access, indexes/combined filters, staged
   reads, simultaneous close/application/withdrawal and capacity conflicts.
4. Generate independent random `AEC_JOB_HMAC_SECRET` (32+ characters) per
   project. Secret rotation hides older listings until reapproved/reopened.
   Never put keys in client env or Git. Jobs staff gate
   `AEC_JOBS_ENABLED=true` and `AEC_JOBS_STAGING_VERIFIED=true` only after
   staff/staging validation; `AEC_PUBLIC_JOBS_ENABLED=true` after editorial
   validation; `AEC_JOB_APPLICATIONS_ENABLED=true` only after Phase 2 consent,
   Turnstile, rate, outbox and privacy gates validated. Use the new
   `job_application` action in challenge configuration.
5. Run `pnpm check`, `pnpm test:e2e`, `pnpm test:e2e:intake`,
   `pnpm test:e2e:recruitment`, `pnpm test:e2e:jobs`. Fixture uses loopback
   HTTPS with synthetic rows; browser writes intercepted, actual service
   logic exercised in unit tests against the transaction model.
6. Vercel: exact HTTPS app origin, protected previews, independent envs;
   no provisioning/expiry/notification keys in runtime. No new cron deployed.
   Job routes are dynamic, no-store, links unprefetched; PWA caches only
   offline shell, not live jobs, applicant data or API.

## Optional persistent expiry
Use dedicated `rows.read` / `rows.write` operator key in ignored
`.env.jobs`. Run once for read-only plan, then explicitly apply only against
reviewed staging (set `AEC_JOB_EXPIRY_ENABLED=true` in operator env):

```sh
pnpm appwrite:expire-jobs --plan
pnpm appwrite:expire-jobs --apply --confirm-project=YOUR_STAGING_PROJECT_ID
```

Batch is max 50 due jobs. Transaction checks deadline and revision, records
expired/closed metadata and audit. It skips stale/conflicted rows; rerun
read-only and reconcile until drained. No destructive action or scheduler
required for public expiry enforcement. Scheduling/monitoring on approved
operator host is a later operational step (not implemented on your server).

## Deliberate limitations and release blockers
- One listing per mandate (relist uses same slug); salary, employer brand,
  resume uploads/scanning, public applicant portal/status and direct employer
  access deferred; no forced candidate deduplication or auto-screening.
- Candidate withdrawal is manual and verified; after ATS linkage, use
  recruitment and privacy workflow. Phase 3 terminal-stage scoped introduction
  revocation restriction is inherited from main; resolve with data protection
  owner and validate terminal scoped-consent handling before release.
- No new external ATS vendor, mail, employer disclosure or background
  scheduler; existing Phase 2 outbox remains gated. No real credentials,
  Appwrite migration, production data, live provider UAT or Vercel deployment
  executed here. Staging must verify SDK compatibility, query/index constraints,
  transaction conflicts and full consent/deletion/retention processes.

# Phase 2 — onboarding, consent and lead ingestion (v0.3.0)

## Deployment decision

AEC Guild uses the **existing self-hosted Appwrite deployment**. No Appwrite
installation, Docker Compose, upgrades, host changes or new server are part of
this phase. Vercel hosts the Next.js app. Use an isolated project/database on
that existing server for staging; never point preview deployments at production.
This supersedes Appwrite Cloud wording in the historical master engineering plan.

The deployed Appwrite version, HTTPS endpoint, project configuration and
provider permissions must support the pinned Server SDK's TablesDB APIs:
row transactions and transaction-aware reads, typed columns/indexes, atomic
increments, permissions and uncached queries. Messaging is optional and has its
own compatibility test. An old deployment is **not** silently upgraded; report
incompatibility and keep the release disabled. No live provider credentials
or verified existing server version were available when this code was written.

## Product scope and exact routes

| User | Entry point | Outcome |
|---|---|---|
| Employer (guest) | /employers/hire | Hiring requirement saved as unassigned new lead |
| Candidate (guest) | /professionals/join | Candidate registration, status new; receipt pending review |
| Guest | /contact | General, hiring, correction or privacy inquiry |
| Manager | /workspace/leads | Same-team consented employer leads |
| Manager | /workspace/professionals | Same-team consented candidate registrations, duplicate-review hint |
| Recruiter | /workspace/leads and /workspace/professionals | Own assigned records with active applicable consent |
| Manager | /workspace/privacy | Same-team consented contact requests and verified withdrawal |
| Owner/finance/verifier/publisher without recruiting role | workspace | No implied recruitment/consent grants |

Candidate and employer onboarding is **guest intake**, not account registration
or an employer/candidate self-service portal. A candidate is not automatically
verified, assigned, matched, published or shared. Employer firms are not
automatically trusted. Case assignment, CRM/ATS state transitions, merging,
organization accounts, job applications, messaging UI and CV upload/scanning
are not included. Portfolios are optional HTTPS links; no fetching them from
server. Use fake data in tests and do not collect IDs or sensitive documents.

## Flow

```mermaid
flowchart TD
 A[Guest form with notice and separate opt-in] --> B[POST intake API]
 B --> C[Origin, bounded JSON, Zod, policy version]
 C --> D[Turnstile server validation and durable rate limit]
 D --> E[Receipt lookup by team-scoped idempotency key]
 E -->|matching replay| F[Existing opaque receipt]
 E -->|different payload| G[409 conflict]
 E -->|new| H[Appwrite multi-table transaction]
 H --> I[Subject row + receipt + purpose grants + audit + outbox]
 I --> J[Commit and independent confirmed receipt read]
 J --> F
 H -->|unconfirmed| K[Retry same key; no fake success]
 F --> L[Staff scoped review]
 L --> M[Optional separate notification worker]
```

The browser supplies the UUID idempotency key and false-by-default optional
marketing consent. The server selects the team from trusted configuration;
never take role, team, status, assignments or consent version from arbitrary
client fields. A HMAC binds the validated payload to an opaque deterministic
submission identity. Replay with unchanged payload returns the original
receipt; changed payload with same key yields conflict. Keep the HMAC secret
stable per environment; rotating it requires an explicit replay strategy.
Rate limits are 120 global and 5 per normalized email per ten-minute window;
provider failure denies submission. Rate limiting and challenge apply to replays too.
Idempotency is retained only in memory on the form for unchanged retries, not
across reload/device changes. The candidate matching lookup is advisory
(normalized email / digits-only phone in same team). It does not reveal or
modify another candidate. Concurrent submissions may not produce a duplicate
hint; review independently. Every receipt is committed together with new
subject, required grant, optional marketing grant, audit and both outbox
intents. Appwrite transaction support on the existing host is a release gate,
not a mocked success. The worker and browser never claim actual inbox delivery.

## Consent and authorization

Purpose-specific grant records include subject type, team, receipt-associated
subject ID, notice version, grant time and source. Staff repository list and
detail reads first enforce verified session/team/role and row scope, then
require an unambiguous current grant for the applicable purpose. Missing,
invalid, conflicting or truncated consent data denies access. Old seed records
without grants are intentionally not surfaced; never invent/backfill consent.
Marketing opt-in does not authorize sharing candidates with employers and no
marketing delivery route is present.

Withdrawal: submit contact inquiry with original reference, email and purpose.
Manager must independently verify identity/control of that contact via approved
manual process (receipt+email equality is a lookup constraint, not proof).
The staff UI requires a verification-method attestation. Server resolves
original receipt, same-team subject, matching email and active grant inside a
transaction; appends withdrawal event referencing grant and request, closes
inquiry and adds audit. Existing grants are not rewritten. Unconfirmed commit
does not report withdrawal. New reads and guest notification checks fail
closed; already disclosed information or a notification already being delivered
cannot be recalled. No automated retention/deletion, data access/export request,
re-consent, legal-basis adjudication or DSR SLA implementation in this increment.
Agree and implement retention, erasure, audit retention/access and manual
identity-verification procedure before collecting real data. App-level audit
is append-only by convention, not tamper-proof provider storage.

## File structure

```text
appwrite/schema/
  001-phase-one.json      # original private tables, unchanged
  002-phase-two.json      # additive optional fields + indexes
scripts/
  appwrite-schema.mjs     # merged manifest + drift verification
  migrate-appwrite.mjs   # dry-run / explicit-project apply
  dispatch-intake.mjs    # opt-in Messaging worker
  outbox-policy.mjs      # due states, retry / provider outcome
src/
  app/(public)/          # employer, candidate, contact pages
  app/(staff)/workspace/ # gated lists and details
  app/api/v1/intake/[kind]/route.ts
  app/api/v1/staff/consent/withdraw/route.ts
  components/intake-form.tsx, intake-page.tsx, turnstile-widget.tsx
  config/intake-env.ts    # staged release config
  domains/intake/        # strict contracts, validation, row/receipt plan
  domains/governance/    # purpose ledger and current grant
  server/intake/         # transaction orchestration and Appwrite adapter
  server/governance/    # ledger lookup and verified withdrawal
  server/repositories/  # consent-aware scoped reads
  server/security/      # bounds, rate limit, Turnstile, audit
tests/unit/             # policy, routes, transactions, consent and auth
tests/e2e-intake/       # synthetic-enabled browser fixture
tests/integration/      # explicitly isolated provider smoke tests
```

Migration 002 extends the existing 15 tables, does not drop data, change required
fields, or enable client permissions. The five extended tables are
intake_submissions, professionals, contact_inquiries, consent_records and
notification_outbox. Employer leads and audit use existing definitions.

## Configure the already-deployed server

Use the existing HTTPS https://your-appwrite-host/v1 endpoint and intended
isolated project ID, database ID, staff team ID, distinct runtime and auth keys,
then follow [Phase 1 setup](APPWRITE_SETUP.md) if not already configured.
Run only application schema migration, **not Appwrite installation**. Provisioning
key belongs in ignored .env.provision, not Vercel. Back up staging before apply.

```sh
pnpm install --frozen-lockfile
pnpm appwrite:plan
pnpm appwrite:migrate
pnpm appwrite:migrate --apply --confirm-project=YOUR_ISOLATED_PROJECT_ID
pnpm appwrite:migrate
pnpm test:integration
pnpm test:integration:intake
```

For the second integration smoke, use .env.integration with exact
APPWRITE_TEST_PROJECT_ID and APPWRITE_INTAKE_TEST_ONLY=true; existing runtime
config must point to the isolated project. It stages synthetic records,
checks external invisibility and rollback, then tests commit, private
permissions and consent query, and cleans up its own rows. It dispatches no
mail. If cleanup is unconfirmed, inspect the listed synthetic IDs in staging.
The first smoke tests the Phase 1 synthetic staff session and direct SDK denial.
Neither smoke has been run against the actual server in this implementation.

Application envs (use ignored .env.local / Vercel server environment):
- APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_DATABASE_ID,
  APPWRITE_STAFF_TEAM_ID, APPWRITE_RUNTIME_API_KEY: already hosted backend.
- APP_BASE_URL: exact staging or production application origin.
- AEC_INTAKE_HMAC_SECRET: independent private stable 32+ character secret.
- TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY: registered approved hostname
  (site key public, secret server-only). Test actual challenge and abuse limits.
- AEC_CONSENT_POLICY_VERSION and AEC_CONSENT_POLICY_URL: approved version and HTTPS
  privacy notice. Actual wording and retention policy must be approved.
- AEC_INTAKE_STAGING_VERIFIED, AEC_CONSENT_APPROVED, AEC_OUTBOX_VERIFIED,
  AEC_INTAKE_ENABLED: **all default false**. Set true only after actual
  corresponding staging sign-off. No fake attestations in production.
- AEC_GUEST_EMAIL_VERIFIED: default false. In-app receipt suffices while no
  approved guest mail provider; no ghost Appwrite user is created.

## Notifications

The outbox is private and durable, not external dispatch from the intake
request. A separate operator worker can use existing Appwrite Messaging after
checking its provider configuration and your host version's direct email
recipient support. Configure a dedicated restricted key in ignored
.env.notifications (rows.read/write, teams.read, users.read, messages.read/write as
available) and AEC_NOTIFICATION_ENABLED=true. Use a dedicated worker or
approved scheduler on existing infrastructure; don't add broad key to Vercel.

```sh
pnpm appwrite:dispatch-intake
pnpm appwrite:dispatch-intake --apply --confirm-project=YOUR_ISOLATED_PROJECT_ID
```

First command is read-only plan; second explicitly claims due leases and submits
or reconciles deterministic Messaging IDs. It limits attempts, retries with
backoff, checks confirmed active same-team manager recipients and applicable
guest grant; generic email contains no candidate details. Unknown, partial and
terminal provider outcomes require review; provider-reported sent is not proof
of mailbox delivery. Audit operational retries, lease recovery and concurrent
workers in staging. Guest intents are blocked by default and are not
automatically replayed by flipping the flag. No messaging provider or scheduler
was created and no messages were sent by this task.

## Verification and go-live

Local: pnpm check; pnpm test:e2e; pnpm test:e2e:intake. The latter tests
actual browser form interactions against synthetic intercepted API and challenge
responses, not live provider integration. CI runs both browser suites.
Confirm on real isolated project: migration drift and replay, schema quota,
auth/RBAC/MFA, transaction isolation/atomic rollback/duplicate key concurrency,
consent ledger queries and cross-team/withdrawal denial, actual rate increment
limits, real Turnstile hostname/action and expiry, and notification worker
delivery/reconciliation. Test with synthetic identities and authorized test
inboxes only. Before live release: privacy approval, retention and manual
verification procedure, WAF/abuse protection, data handling/cleanup,
security review, accessibility and actual device UAT. No real data submitted
and no production gate enabled during this implementation.

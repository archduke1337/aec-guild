# AEC Guild

Specialist AEC recruitment platform, built by Zocav. Phase 11 production account pilot: live Appwrite migration, password-only staff provisioning and deployment verification. Operational recruitment release gates remain separate.

## Stack

Next.js 16.5.3 App Router, React 19.3.1, HeroUI 3.2.9, Tailwind 4.3.5, TypeScript strict,
Appwrite Server SDK, pnpm 11.25.0, Node 24.x, Vitest and Playwright.
Deployment target: Vercel, with your existing self-hosted Appwrite server. Installable PWA foundation with an offline-only static fallback.

## Local development

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:3000. Public preview routes render without external services.
Intake and staff authentication are disabled by default until the backend
and business/privacy approvals are ready. The preview is intentionally not indexed.

```sh
pnpm check
pnpm exec playwright install chromium
pnpm test:e2e
pnpm test:e2e:intake
pnpm test:e2e:recruitment
```

Never put secrets in Git. Copy .env.example to .env.local only when isolated Appwrite
development project credentials are available. Do not use production credentials in previews.

## Source of truth

- docs/MASTER_PLAN.md — complete system, business, security and release plan.
- docs/STATUS.md — implemented foundation, pending checks and decisions.
- AGENTS.md — mandatory implementation constraints for coding agents.
- appwrite/schema/README.md — schema migration boundary.

Next steps: configure an isolated project on your existing Appwrite server, run
the additive migrations and verify real SDK compatibility, auth, transactions,
consent and notifications before enabling real forms. No server installation.

## Phase 1 Appwrite integration

Read [Appwrite setup](docs/APPWRITE_SETUP.md) and the
[architecture & file structure](docs/PHASE_ONE_ARCHITECTURE.md).
The workspace login, TOTP/recovery-code MFA, optional recovery, session
enforcement and role-scoped reads are implemented. They stay closed until
valid environment configuration and isolated staging verification. The
schema migration is additive; scoped operator and runtime keys are recommended.
The owner-approved password-only pilot also accepts one server-only runtime key.
`pnpm appwrite:plan` prints the offline schema inventory.

## Phase 2 onboarding and consent

[Implementation, structure and verification checklist](docs/PHASE_TWO_INTAKE.md).
Guest employer, candidate and contact intake; atomic submissions, consent
ledger, manager privacy review, duplicate hints, scoped candidate views and
opt-in notification worker. Check [status](docs/STATUS.md) for verification
limits. No accounts for guests, live mail or production activation yet.

## Phase 3 recruitment CRM / ATS

[Recruitment architecture, file structure, security and runbook](docs/PHASE_THREE_RECRUITMENT.md).
Scoped staff assignment and lead conversion, private organizations and approved
mandates, per-mandate candidate pipeline, separate scoped consent, manually
recorded introductions/interviews/offers/hires and follow-ups. Release flags
default closed; see docs/STATUS.md for local versus actual backend verification.

## Phase 4 job board and applications

[Job publishing, application-to-ATS integration, architecture and runbook](docs/PHASE_FOUR_JOBS.md).
Review and publication are separate; guest applications require consent and
independent release gates. Deadline enforced at read and commit preparation.
Optional operator expiry reconciliation; no production migration or deployment.

## Phase 5 verification and notifications

[Verification architecture, evidence scanner and delivery runbook](docs/PHASE_FIVE_VERIFICATION.md).
Independent check-level consent and review, optional private PDF quarantine,
manager delivery monitoring and safe rescheduling. No automatic badge or live
scanner/provider/deployment; closed by default until approved staging.


## Phase 6 security and release review
See [audit register and staging/recovery checklist](docs/PHASE_SIX_SECURITY_AUDIT.md).
The v6 additive migration adds an index, not new tables. Public intake requires
a configured staff auth path; the password-only pilot explicitly defers MFA.
`pnpm appwrite:migrate --verify --confirm-project=YOUR_STAGING_PROJECT_ID`
is a read-only completeness check and requires `APPWRITE_TEST_PROJECT_ID`
matching that isolated project. No direct Appwrite user access is permitted.

## Phase 7 production provisioning and containment
See [live provisioning evidence, containment and release gates](docs/PHASE_SEVEN_PROVISIONING.md).
`pnpm appwrite:bootstrap` is a read-only initial-project inventory by default.
It can provision exact missing resources only with explicit project confirmation.
Strict production readiness is not established; the newly provisioned production
database and buckets were contained after provider enablement drift.

## Phase 8 audit remediation

See [remediation register and release checklist](docs/PHASE_EIGHT_REMEDIATION.md) and
[account routes](docs/ACCOUNT_PORTALS.md). Schema v8 adds UID-bound portal
onboarding and applications, owner staff lifecycle controls and system readiness.
All new recruitment writes remain default-closed; no live migration or release.

## Phase 9 account governance

See [account governance and staff lifecycle](docs/PHASE_NINE_ACCOUNT_GOVERNANCE.md).
Additive schema v9 supports explicit employer organization memberships,
self-service consent withdrawal and serialized staff access lifecycle. All new
release attestations default false; no production migration or deployment.

## Phase 10 brand, commercial and inquiry operations

[Architecture, asset inventory, role scope and staged commercial register](docs/PHASE_TEN_COMMERCIAL_BRAND.md).
Shared logo-based theme, favicon and PWA icons; manager actual-placement confirmation, independent finance invoice and externally reconciled receipt recording; inquiry status and staff directory paging. Commercial release gates remain off until verified staging and an approved process.

## Phase 11 production account pilot

[Production reconciliation and password-only staff access](docs/PHASE_ELEVEN_PRODUCTION_ACCOUNT_RELEASE.md). Staff accounts are created by an owner and use direct email/password sign-in; no invitation activation. Reset passwords in Appwrite Console while SMTP is deferred.

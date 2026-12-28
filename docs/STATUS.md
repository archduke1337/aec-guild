# Implementation status — Phase 2 (v0.3.0)

## Implemented in source
- Phase 0 public site, offline-only PWA and Phase 1 SSR staff authentication,
  MFA/recovery gates, RBAC/ABAC, scoped read-only workspace and audit retained.
  Restored the MFA-required exception handling in session revocation to fix a
  post-Phase-1 regression (no false logout confirmation).
- Phase 2 guest employer requirement, candidate registration and contact/privacy
  inquiry forms, strict validation, explicit notice version, required
  purpose-specific consent, optional independent marketing opt-in, Turnstile,
  bounded same-origin API and durable shared rate counters.
- Transactional ingestion: subject + receipt + grants + audit + outbox
  intents, deterministic team-scoped identity and HMAC payload fingerprint,
  confirmed commit or safe retry, candidate duplicate-review hint (no merge).
- Additive migration 002 extends five of the existing 15 private tables.
  No destructive changes or server installation.
- Manager same-team candidate/lead and contact queues, assigned recruiter read
  scope, fail-closed current-purpose consent checks, verified manager
  withdrawal with append-only event and audit; owner has no implicit grant.
- Separate explicit-project Appwrite Messaging worker with leases, bounded
  retry, deterministic provider ID, recipient restrictions, reconciliation and
  guest delivery blocked by default. No live provider action.
- Existing self-hosted Appwrite architecture; Vercel remains application host.
  Full setup/architecture and release checklist in PHASE_TWO_INTAKE.md.

## Local verification (28 December 2026)
- Offline schema plan: 15 private tables; merged schema v2 validated.
- ESLint, strict TypeScript and production Next.js build passed.
- Vitest: 73 tests passed, including mocked transaction failure/retry,
  request and provider boundaries, purpose consent, verification and scope,
  and notification policy. No real Appwrite calls in unit tests.
- Playwright: 10 default-disabled foundation tests and 4 enabled synthetic
  form tests passed on desktop/mobile Chromium emulation. Verified retry
  identity, receipt, candidate form, withdrawal inquiry, gating and offline
  shell. Enabled fixture intercepts challenge and intake APIs in browser.
- Optional real provider smoke scripts added; require explicit isolated
  Appwrite project. Not executed against a real instance.

## Remaining gates
No server installation, live Appwrite endpoint/version/credentials, live schema
migration, real staff session/MFA, transaction/rate concurrency or actual
Turnstile or Messaging delivery verified during this increment. All intake
release flags are false by default. No production deployment or real data.
Onboarding is guest intake, not candidate or employer accounts; review is
read-only except verified withdrawal. Assignment/CRM workflow, ATS/jobs,
candidate-employer sharing consent, merge, CV upload/scan, organization
accounts, marketing delivery, automated retention/deletion and full data
subject request process remain deferred. Client privacy/consent approval,
retention/erasure policies, operator verification procedures, abuse/WAF,
worker scheduling and reconciliation, actual Appwrite SDK compatibility,
provider key scope, migration replay, security assessment and UAT are required
before live release. Application audit is not tamper-proof. Physical
PWA install, Safari/iOS and accessibility validation remain unverified.

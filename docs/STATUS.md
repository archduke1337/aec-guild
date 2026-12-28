# Implementation status — Phase 1 (v0.2.0)

## Implemented in source
- Preserved Phase 0 Next.js App Router + HeroUI + Tailwind + TypeScript foundation,
  static public site, gated intake and only-offline-shell PWA. No unapproved
  traffic, personal data collection or fake listings.
- Versioned additive Appwrite schema: 15 Release-A server-only tables, typed
  columns and indexes; schema plan, drift checking and provisioning script.
- Staff SSR email/password sign-in, HttpOnly Secure/SameSite Strict cookie,
  configurable verified TOTP/recovery-code MFA, optional Appwrite recovery OTP,
  current-session revocation, no open website signup. Durable per-account and
  global fixed-window counters; same-origin bounded auth POSTs; safe audit.
- Active identity is freshly resolved from Appwrite Account, confirmed fixed
  staff Team membership and active matching server-only profile; allowed
  Team role intersection. Profile operator sync/disable and rate bucket prune.
- Protected workspace shell, read-only scoped employer lead list/detail,
  owner-only same-team staff profile directory. Repositories authorize
  independent of layout and verify retrieved row scope; no owner override.
- Independent unit, mocked-provider auth handler, repository tests and opt-in
  real Appwrite smoke; CI build and browser checks. Documentation now includes
  setup, architecture and operational caveats.

## Verification (28 December 2026)
- `pnpm appwrite:plan`: validated manifest and listed 15 private tables.
- ESLint, strict TypeScript and Next production build passed.
- Vitest: 42 tests passed (pure policy/config/validation plus mocked Appwrite
  provider boundary; not live Appwrite).
- Playwright: 8 tests passed on desktop/mobile Chromium emulation using a
  temporary local Chromium binary. Public pages, gated private access, auth
  endpoint fail-closed behavior, no-store headers and PWA offline/cache
  regression. Physical PWA install and Safari/iOS remain unverified.

## Not implemented, enabled or verified
No actual Appwrite project/credentials provisioned or supplied. Schema replay,
provider column/index compatibility, real team membership and session factors,
API-key permissions, live rate increment concurrency, MFA enrollment, actual
auth/recovery mail and revocation behavior remain staging gates. Mandatory
MFA supports TOTP/recovery-code only and must be tested before enforcement.
All auth endpoints and recovery are explicitly gated by environment; no
credentials have been added to Git. Appwrite Integration smoke is opt-in.
Owner account/role changes are Console/operator controlled; directory is
read-only. No live lead intake or triage mutation, file uploads/storage
scanning, verified consent workflow, transaction/outbox delivery, jobs
publishing, full ATS, verification pipeline, finance or external deployment.
Later tables and columns are staged additions. Audit events are append-only
by application convention rather than tamper-proof provider storage.
Branding remains provisional; real deployments require client-approved
branding, consent, privacy, retention, WAF/abuse protection, cleanup jobs,
provider permissions, threat review and UAT.

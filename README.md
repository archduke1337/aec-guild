# AEC Guild

Specialist AEC recruitment platform, built by Zocav. Phase 1 engineering increment, not production.

## Stack

Next.js 16.5.3 App Router, React 19.3.1, HeroUI 3.2.9, Tailwind 4.3.5, TypeScript strict,
Appwrite Server SDK, pnpm 11.25.0, Node 24.x, Vitest and Playwright.
Deployment target: Vercel. Installable PWA foundation with an offline-only static fallback.

## Local development

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:3000. Public preview routes render without external services.
No intake forms accept PII and no staff authentication is activated until the backend
and business/privacy approvals are ready. The preview is intentionally not indexed.

```sh
pnpm check
pnpm exec playwright install chromium
pnpm test:e2e
```

Never put secrets in Git. Copy .env.example to .env.local only when isolated Appwrite
development project credentials are available. Do not use production credentials in previews.

## Source of truth

- docs/MASTER_PLAN.md — complete system, business, security and release plan.
- docs/STATUS.md — implemented foundation, pending checks and decisions.
- AGENTS.md — mandatory implementation constraints for coding agents.
- appwrite/schema/README.md — schema migration boundary.

Next steps: provision the isolated Appwrite project, verify the live schema, auth
and permissions, then implement durable intake, consent and transactional outbox
before enabling real forms.

## Phase 1 Appwrite integration

Read [Appwrite setup](docs/APPWRITE_SETUP.md) and the
[architecture & file structure](docs/PHASE_ONE_ARCHITECTURE.md).
The workspace login, TOTP/recovery-code MFA, optional recovery, session
enforcement and role-scoped reads are implemented. They stay closed until
valid environment configuration and isolated staging verification. The
schema migration is additive; separate operator and runtime keys are required.
`pnpm appwrite:plan` prints the offline schema inventory.

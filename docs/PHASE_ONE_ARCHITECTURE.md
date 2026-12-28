# AEC Guild — Phase 1 architecture

## Architectural style

A **modular monolith**: one Next.js App Router deployment on Vercel (target);
Appwrite is the backend of record. Public routes are static by default; workspace
is dynamically server-rendered. Frontend uses HeroUI and Tailwind. No direct
client-side Appwrite database API and no separate Express service. Existing PWA
continues to cache only a public offline shell.

```mermaid
flowchart TD
    Visitor[Browser / PWA] --> Public[Public Next.js pages]
    Visitor --> Auth[Auth endpoints: same-origin POST]
    Visitor --> Workspace[Dynamic workspace]
    Auth --> Limit[DB-backed rate limiter]
    Auth --> AppAuth[Appwrite Auth]
    AppAuth --> Session[HttpOnly SSR cookie]
    Workspace --> Identity[Fresh account + membership + active profile]
    Session --> Identity
    Identity --> Policy[RBAC and ABAC]
    Policy --> DAL[Server-only repositories]
    DAL --> DB[(Appwrite TablesDB)]
    DAL --> Audit[Audit events]
    Limit --> DB
    Audit --> DB
    Provision[Separate migration operator] --> DB
```

Trust boundaries: public browser is untrusted; credentials only go to same-origin
POST handlers and Appwrite. Appwrite session verifies the account and reads the
confirmed membership of the fixed team. Privileged data SDK uses a separate
rows-only server API key, which bypasses ordinary Appwrite ACLs and therefore
must never leave the server. Repositories filter queries using trusted actor
scope, independently verify every returned row and return limited data-transfer
objects. No client-supplied role, team, owner or consent flags are authoritative.

## Directory tree

```text
aec-guild/
├── src/
│   ├── app/
│   │   ├── (public)/                 Marketing and public jobs (existing)
│   │   ├── (auth)/workspace/         Login, MFA and optional recovery views
│   │   ├── (staff)/workspace/        Dynamic layout, overview, leads, staff
│   │   ├── api/v1/auth/              Login, MFA, recovery, logout POST endpoints
│   │   ├── api/health/               Safe non-diagnostic liveness endpoint
│   │   └── manifest.ts               PWA manifest
│   ├── components/                 Shared UI / PWA controls
│   ├── config/                     Environment schema, AEC specialisms
│   ├── domains/
│   │   ├── identity/staff.ts        Typed identity + authoritative fact checks
│   │   ├── intake/                  Existing strict intake validation
│   │   └── recruitment/              Existing recruitment state machines
│   ├── server/
│   │   ├── appwrite/clients.ts       Request-scoped Session, runtime and Auth SDK
│   │   ├── auth/                    Session, cookie, MFA-aware resolution,
│   │   │                             protected recovery token envelope
│   │   ├── authorization/           Central role and resource-scope policy
│   │   ├── repositories/            Scope-constrained leads and staff queries
│   │   └── security/                Bounded forms, atomic limits and safe audit
│   └── styles/                      Shared tokens / HeroUI styles
├── appwrite/schema/                 Versioned, executable data dictionary
├── scripts/                         Additive migration, staff sync, rate prune
├── tests/unit/                      Policies, mocked SDK route and DAL tests
├── tests/integration/               Opt-in real isolated Appwrite smoke
├── tests/e2e/                       Playwright public/PWA/private gate regression
├── docs/                            Master plan, setup, architecture, status
├── .github/workflows/ci.yml          CI: install, lint, typecheck, test, build, e2e
└── .env.example                     Empty env contract; actual values ignored
```

## Identity and policy flow

1. Validate Origin, bounded POST form and exact accepted fields.
2. Atomic database-backed rate limit; issue Appwrite session using a dedicated
   sessions-only key. An account is not inherently an approved staff member.
3. If Appwrite requires MFA, store only a separate 10-minute pending cookie.
   TOTP/recovery-code challenge never grants staff access on its own.
4. Verify current account, confirmed membership in fixed Team, allowed roles,
   active matching staff profile and—if required—provider-verified MFA session.
5. Persist a safe audit event before issuing HttpOnly, Secure (HTTPS),
   SameSite=Strict host-scoped session cookie. Never return role credentials or
   session secret in JSON or local storage.
6. Every private request repeats identity/membership check; request-local React
   memoization only. Each repository rechecks authorization, independent of
   layout/navigation. Logout clears client cookies and attempts provider
   revocation, reporting local-only sign-out if revocation is not confirmed.

## RBAC and ABAC

**RBAC** decides whether a role may attempt an operation; **ABAC** decides
whether this real actor can access this actual resource. Role and attributes
are loaded on the server. Default deny. There is no automatic owner bypass.

| Role | Phase 1 observable privileges | Reserved later action policy |
|---|---|---|
| Owner | Workspace, same-team staff directory | Controlled staff/role administration |
| Manager | Workspace, leads in confirmed team | Scoped triage, mandate/workflow approval |
| Recruiter | Workspace, leads assigned to their auth UID within team | Scoped transitions, consented introductions |
| Verifier | Workspace only | Assigned check with evidence and consent |
| Publisher | Workspace only | Approved same-team job publishing |
| Finance | Workspace only | Finance scope is not implemented yet |
| Guest | Public content, authenticated flow opt-in only | No private data |

Multi-role staff explicitly receive each approved role. An owner who needs
lead access also needs the manager/recruiter grant. Same-team resource,
assignment, consent, approved employer, active mandate and evidence conditions
are expressed centrally for later services; verification/sharing/publishing
workflow endpoints are not yet implemented. Unimplemented actions grant no
feature through the application. List queries and detail ID access are both
enforced; malformed/out-of-scope details return no data. Owner directory lists
profile activation only, not a falsely computed live role or account status.

## TablesDB relationships

An Appwrite Auth UID maps to `staff_profiles.$id = authUserId`.
`teamId` defines the staff scope; `employer_leads.ownerId` relates to an
approved staff UID. Core data references are immutable IDs, validated in
domain services when the workflow is built (not relational foreign-key
cascades). Table schema is deliberately staged rather than claiming all future
CRM data and transactions exist.

- Identity/security: staff_profiles, rate_limit_buckets, audit_logs.
- Intake: employer_leads, contact_inquiries, professionals, intake_submissions,
  disciplines, consent_records, documents.
- Job workflow foundation: jobs, job_applications.
- Operations: follow_ups, notification_outbox, site_settings.

15 private tables defined. Runtime roles are not database columns; Appwrite
Team is authority. Row data and application DTOs are different boundaries.
Optional fields are genuinely optional; future salary, advanced skills, employer
organizations, mandates, verification evidence and commercial tables are deferred
until their next migrations. No automated notification workflow, file storage,
consent ingestion or private data mutations are enabled yet.

## Privacy and deployment constraints

Appwrite API keys are project-level scopes, not isolated per table. This makes
separation of runtime/auth/provisioning keys, strict server code review and
separate project environments essential. Disabled tables plus empty grants are
defense-in-depth, but real provider SDK denial must be tested. Audit events are
append-only by application convention, not immutable or tamper-evident at the
provider level. Login fixed windows are basic bounded protection, not a
distributed denial-of-service defense. Private workspace/auth URLs and API
responses are no-store/noindex; the service worker never caches them. Keep
unauthenticated intake closed until consent, durable limits, transactions,
outbox, uploads and real staging verification are finished. No deployment was
performed as part of this code increment.

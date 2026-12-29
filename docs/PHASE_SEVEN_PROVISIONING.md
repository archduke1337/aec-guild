# Phase 7 — production provisioning and release gate (29 December 2026)

**Status: provisioned, deliberately contained; not production-ready.** Authorized
owner confirmed a dedicated, initially empty production Appwrite project on
the existing self-hosted instance. The project-level API key was used only for
project-scoped operator tasks. No Appwrite installation, host changes, candidate
records, staff accounts, test rows/files, provider messages, or deployment.

## Live backend evidence

- HTTPS health endpoint reported Appwrite 2.8.0; pinned node-appwrite 33.1.0
  authenticated and listed the initially empty DB/team/bucket inventory.
- Created `aec_guild` with merged schema v6: 23 tables, 275 columns, 85 indexes.
  All provisioned with empty table grants and enabled row security. Bulk table
  creation on this version requires index input `attributes` instead of
  `columns`; response and independent snapshots verify canonical columns,
  availability, counts, shape, index definitions and permissions.
- Created `aec_staff` (0 members). No user or team role assigned; application
  RBAC/ABAC still requires independently verified staff membership and profile.
- Created `aec_verification`, `aec_private_intake`, `aec_public_assets`.
  File security enabled, zero bucket grants, max 3 MiB, explicit extensions,
  encryption/antivirus settings enabled, transformations off; no files.
  Intake and assets are reserved and disabled; evidence was also disabled as
  part of containment. These settings do not prove scanning actually works.
- **Release-blocking provider finding:** initial creation and immediate reads
  reported disabled tables, but subsequent inventory reads showed several
  enabled; further drift occurred after re-locking empty tables. The cause is
  not verified (do not assume which actor or service changed it).
  Anonymous list requests initially returned HTTP 200 with zero records/files,
  not conclusive permission denial. No record/file data were returned.
- Containment: explicitly disabled the parent database and the evidence bucket
  (no deletions). Bucket update with omitted options reset extension/size/
  transformation fields, so restored the entire explicit locked bucket policy
  and re-read. Re-locked enabled empty tables with no existing table grants.
  Independent final snapshot reported **database disabled, 23/23 tables
  disabled, all 275 columns and 85 indexes present and available, 3/3 buckets
  disabled**, zero grants and row/file security. Read-only probes then reported
  23/23 privileged table list reads succeeded, 23/23 anonymous table lists
  denied, 3/3 anonymous file lists denied. This is evidence of containment only,
  not proof of record isolation, authenticated role boundaries or provider
  mutation semantics with the database enabled.

No real data was inserted and data access flags remain closed. Preserve the
contained state, review Console activity/audit and server version/worker
behavior with the operator, and repeat this verification before re-enablement.
Never label an empty HTTP 200 list or WAF response as authorization proof.

## Source remediation and operator workflow

`scripts/bootstrap-appwrite-project.mjs` is a separate guarded initial-project
utility, not a replacement for incremental migrations. It supports exact
snapshots, a small bounded create cohort, explicit empty-table re-lock and
containment verification. It refuses unexpected existing schema, permissions or
incomplete table snapshots. It does not delete resources, reset existing
tables, create users, or enable already-disabled databases/buckets.

Using an ignored, separate operator environment with the exact project and
resource IDs and freshly issued narrow provisioning key:

```sh
pnpm appwrite:bootstrap                                  # read-only plan
pnpm appwrite:bootstrap --apply --confirm-project=EXACT_NEW_PROJECT_ID
pnpm appwrite:bootstrap --verify --confirm-project=EXACT_PROJECT_ID
pnpm appwrite:bootstrap --verify-contained --read-denials --confirm-project=EXACT_PROJECT_ID
```

Both verify modes are read-only. The last mode expects deliberately disabled
database, tables and buckets. `--read-denials` distinguishes typed provider
denials from an empty success response; an inconclusive result is nonzero.
`--lockdown-empty-tables --confirm-project=EXACT_PROJECT_ID` is an explicit
separate remediation command for an enabled DB with exact empty affected tables
and no broad grants; never apply it to an active environment without review.
For incremental schema evolution use existing manifest migration commands.

The copied .env.example exposed an integration regression: blank optional
consent URL/endpoint values could throw inside Zod refinements and yield a
public 500, and a blank optional introduction notice blocked recruitment.
Configuration is now fail-closed on malformed URLs, disabled features bypass
unnecessary parsing, and blank introduction notice never allows disclosure.
Malformed candidate portfolio URLs are rejected normally.

## Remaining release work (blocking)

1. Revoke the exposed operator API key after provisioning. Create new scopes
   in Appwrite Console: separate session issuer `sessions.write`, runtime
   `rows.read/rows.write`, provisioning schema scopes, and optional dedicated
   evidence, scanner, notification and job-expiry scopes. Do not copy the
   provisioning key into app runtime, GitHub, Vercel or a browser. Follow
   [Appwrite setup](APPWRITE_SETUP.md) and verify labels on the installed version.
2. Create **separate staging project**, not a different database in production.
   Diagnose unexpected table enablement, validate backup/restore, apply schema
   and run `test:integration`, `test:integration:intake`,
   `test:integration:recruitment`, actual permissions with synthetic records,
   transactions, MFA, provider/scanner/delivery. Require staff/team role tests
   and synthetic UAT before production data. Production remains contained.
3. Create authorized staff accounts using Console, verify email, enroll MFA,
   assign only required team roles, sync staff profiles via the operator tool.
   No staff account or credentials created by this phase.
4. Vercel Git import from the reviewed merged source was attempted on the
   authorized team. The Vercel API returned a missing GitHub Login Connection
   error; no project or deployment was created. Owner must connect GitHub
   account and authorize repository access. Import then preview with separate
   staging credentials, never production credentials in preview. Exact
   approved HTTPS origin and secret values belong in Vercel Secrets, never Git.
5. Set approved public business/legal/consent materials, real Turnstile,
   provider-specific secrets, rate limits, monitoring, private scanner,
   operational/privacy approval, device and accessibility tests. Keep all
   production feature flags false until gates clear. Do not automatically
   enable the contained database or buckets; owner explicitly approves a
   reviewed enablement after provider diagnosis and independent staging pass.

## Local verification

Actual provider reads and bootstrap metadata are separate from modeled local
tests. See [status](STATUS.md) for local test results. The operator key is not
part of this repository or any Vercel configuration. No PII, credentials,
production project ID or endpoint recorded in tracked files.

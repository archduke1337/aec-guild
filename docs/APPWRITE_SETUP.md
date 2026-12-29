# Appwrite existing deployment — project configuration and verification

**Appwrite is already self-hosted on your server.** Nothing here installs,
replaces, upgrades or deploys Appwrite. Configure only an isolated project on
that existing instance, after verifying its version supports the pinned
TablesDB transaction/column SDK. Phase 2 details: [intake](PHASE_TWO_INTAKE.md). Phase 3 details: [recruitment](PHASE_THREE_RECRUITMENT.md). Phase 4 details: [jobs and applications](PHASE_FOUR_JOBS.md). Phase 5 details: [verification and private evidence](PHASE_FIVE_VERIFICATION.md). Phase 6: [audit and release gates](PHASE_SIX_SECURITY_AUDIT.md).

## 0. Before you start

Use an isolated Appwrite project for development/staging; do not point a preview
at production. Keep `APPWRITE_AUTH_ENABLED=false` for all unconfigured
deployments. Public intake, Storage, messaging, ATS mutations and production
release remain gated. Use a dedicated synthetic staff account for tests and no
real candidate records. The initial GitHub repository is public; private client
requirements or credentials should never be added to it.

Reference: [SSR authentication](https://appwrite.io/docs/products/auth/server-side-rendering),
[TablesDB](https://appwrite.io/docs/products/databases/tablesdb/tables),
[API keys](https://appwrite.io/docs/partners/project/api-keys),
[MFA](https://appwrite.io/docs/products/auth/mfa),
[password recovery](https://appwrite.io/docs/products/auth/email-password).

## 1. Console configuration

1. Select or create an isolated development project on the existing server and note the
   HTTPS /v1 endpoint and exact project ID. Register local and approved staging
   Web platforms. Create a dedicated staff Team with a stable ID. Enable
   membership privacy for unnecessary contact fields. No open staff registration
   in the website; even if Appwrite's account API permits public account creation,
   an ordinary account cannot enter the workspace without confirmed membership,
   an allowed role, verified email and active staff profile.
2. Create **separate** API keys. Do not use a broad master key in the app.

| Key | Scopes | Location |
|---|---|---|
| Session issuer | `sessions.write` | Server runtime only (`APPWRITE_AUTH_API_KEY`) |
| Runtime data | `rows.read`, `rows.write` | Server runtime only (`APPWRITE_RUNTIME_API_KEY`) |
| Schema provisioning | `databases.read/write`, `tables.read/write`, `columns.read/write`, `indexes.read/write` as available in your Console | Local/approved migration operator only |
| Profile sync/prune operator | `users.read`, `teams.read`, `rows.read`, `rows.write` | Local operator only (use separate narrowly scoped key rather than adding to runtime) |

Appwrite scope labels may differ across hosting versions; inspect the selected
Console. Provisioning/script env variable name is
`APPWRITE_PROVISIONING_API_KEY`; choose the appropriate operator key for each
command. Runtime user/member checks use the actual session SDK, not an admin
key. Never share keys in chat or commit them. Rotate exposed keys immediately.

## 2. Local environment

Copy `.env.example` to `.env.local`. Fill the exact endpoint, project,
database ID (e.g. a dedicated stable ID chosen in Console), staff Team ID,
session and runtime keys. Set `APP_BASE_URL=http://localhost:3000` for local
development. For deployment, use the exact HTTPS origin; separate Appwrite
projects and secrets per environment. Generate a random 32+ character secret
for rate bucket HMAC and authenticated recovery-token encryption; do not use a
sample. For example, generate locally with:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Save it only to the ignored environment file. Leave recovery disabled until
provider-tested. MFA may be disabled for isolated local/staging fixture tests
until factor enrollment; HTTPS production build staff authentication (including Vercel preview/production) requires MFA. Runtime
does not read the provisioning key. Put that key in a separate ignored
`.env.provision` only. Use separate short-lived operator keys if possible.

## 3. Schema migration

```bash
pnpm install --frozen-lockfile
pnpm appwrite:plan
pnpm appwrite:migrate
pnpm appwrite:migrate --apply --confirm-project=YOUR_EXACT_DEV_PROJECT_ID
pnpm appwrite:migrate
```

Check every table in Console: no table grants, row security enabled, table
disabled for ordinary client SDK access. Server API-key reads/writes must work
on disabled tables. Read-only check should report zero missing schema items.
Never enable any table for clients, add `Role.any()`, or copy production data
to bypass an error. Existing mismatched schema aborts; review rather than
resetting it. Back up before future changes. The migration is additive,
re-runnable and may leave successfully created resources if interrupted.

## 4. Bootstrap and manage staff

In Appwrite Console, authorized operator creates/invites an existing staff
account, verifies the actual email ownership through the supported process,
joins it to the fixed staff Team, and grants only the intended roles:
`owner`, `manager`, `recruiter`, `verifier`, `publisher`, `finance`.
Appwrite Team owner is a sensitive role; grant it only to approved owners.
No production credentials or temporary passwords in chat/commits; deliver access
using an approved channel. Test a recruiter and manager separately.

After the membership is confirmed, use a profile-sync operator key:

```bash
pnpm appwrite:staff --user=AUTH_USER_ID
pnpm appwrite:staff --user=AUTH_USER_ID --apply --confirm-project=YOUR_EXACT_DEV_PROJECT_ID
```

The first command is read-only. Profile ID is Auth User ID. Roles are not
copied to the profile or stored in client cookies. The operator may disable a
profile immediately using the same script with `--disable`. Offboarding also
requires removal of membership and revocation of all sessions in Console.
The website includes owner-only staff directory read; role grants and account
mutations are intentionally controlled by the authorized Console operator in
this phase (not a browser-shipped admin API).

## 5. Activate in staging, not production

After provisioning and approved synthetic staff setup, set
`APPWRITE_AUTH_ENABLED=true` **only in the isolated dev/staging environment**.
Run `pnpm dev` and visit `/workspace/login`.
TOTP/recovery-code MFA challenge support is present; enroll/configure factors
through the approved Appwrite flow first. To enforce staff second factors set
Set `APPWRITE_REQUIRE_MFA=true` for production (after testing the actual provider session
factor contract). A mandatory MFA setup rejects staff sessions lacking verified
TOTP/recovery-code factors; email/SMS/custom-factor challenge routes aren't
implemented. If challenge fails, never disable MFA just to pass a test.
Appwrite recovery code by email is optional
(`APPWRITE_RECOVERY_ENABLED=true`), only after verifying mail delivery and the
selected Appwrite version's OTP API. Recovery sends generic UI responses and
keeps provider token IDs in a short-lived authenticated encrypted cookie.
Do not advertise verified recovery delivery before testing it.

## 6. Tests / release gate

```bash
pnpm check
pnpm test:e2e
pnpm test:integration
```

Integration smoke needs `.env.integration` (ignored): set
`APPWRITE_TEST_PROJECT_ID` to exact isolated project ID and
`APPWRITE_TEST_STAFF_EMAIL` / `APPWRITE_TEST_STAFF_PASSWORD` to a synthetic,
confirmed, email-verified staff account (non-MFA test account for this smoke).
The command refuses missing config/mismatched projects. It creates a test session,
checks profile and membership, probes direct SDK list denial and revokes the
test session. Never run against production.

Manual staging acceptance, with synthetic data only:
- Guest and ordinary nonstaff login denied; valid staff can log in, sign out;
  disabled profile, unconfirmed membership, removed role and revoked session
  deny on next request.
- Test TOTP/recovery-code MFA incl. wrong and expired challenges; confirm a
  pending cookie cannot read workspace. Test mandatory-MFA enforcement and
  recovery under the actual email provider.
- Add two synthetic lead rows with different owners in fixed Team and one
  synthetic lead in a different Team. Recruiter sees just their own; manager
  sees same-Team records, not other Team; owner without explicit recruitment
  role sees no leads. Direct ID and list query both deny cross-scope; scope
  changes apply on next request. Verify private rows via ordinary SDK fail.
- Confirm actual audit records for allowed reads/login/logout, safe failure on
  unavailable backend, no raw provider errors, no private network cache,
  CSRF rejection, bounded input, rate concurrency and threshold behavior.
- Verify migrations can replay and check indexes/quotas on actual chosen plan;
  test logout revocation and provider recovery session revocation behavior.
- Deploy only after staging review and approved release gates. Auth enablement,
  external email delivery, real Appwrite, Vercel and physical PWA devices are not
  verified by this source implementation.

Rate buckets: fixed 10-minute windows; login cap 60 global / 8 per normalized
account. Recovery request cap 40 global / 3 per account; MFA/reset cap 40 global /
8 per pending challenge. Global limit can create legitimate lockouts under
distributed abuse; validate traffic and add approved platform-level protections.
Rate store uses HMAC IDs, not emails, with atomic increments; DB outage fails
closed. Review/purge expired windows in bounded batches with
`pnpm appwrite:prune-rates`, then `--apply --confirm-project=<project-id>`
after review. Automate with separate least-privilege cleanup job before launch.

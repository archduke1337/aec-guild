# Account portals and password-only pilot

This increment changes the earlier V1 scope at the project owner's request:
single server-side Appwrite service key, password-only sign-in, no SMTP dependency
or email-recovery claims, owner/staff invitation setup and self-service candidate
and employer account/profile dashboards. Phase 8 adds gated account-to-ATS
source integration; it does **not** release intake, verification, publishing or
employer disclosure on production.

## Deployment / architecture

- User-supplied Appwrite settings: `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID`,
  `APPWRITE_API_KEY`. The last is a server-only sensitive value. Default IDs
  are `aec_guild` and `aec_staff`. Vercel's existing origin and independent
  rate secret may be retained; never infer an origin from the untrusted request.
- Set `APPWRITE_AUTH_ENABLED=true`, `APPWRITE_REQUIRE_MFA=false` and
  `APPWRITE_RECOVERY_ENABLED=false` for the explicitly requested password-only
  pilot. Split-key mode and stronger MFA default remain compatible.
- Single-key scope must cover session issuance, rows, and staff invite management
  (users and teams read/write). Broad provisioning/admin scopes are not necessary
  in steady state. Rotate the user-supplied broad operator key and replace it with
  a new restricted runtime key before collecting sensitive recruitment data.
- Schema v7 adds private `portal_profiles` (UID-keyed), `staff_invites` and the
  optional `staff_profiles.operatorEnrolled` field. No existing rows removed.
  Both new production tables use row security and no table grants. The user's
  previously requested enabled state differs from the contained baseline:
  verify direct unauthorized row reads, not only empty list results.
- Invite codes are 256 random bits, bound to the target UID, hash-only at rest,
  expiring and consumed before password setup using a unique atomic claim. Owner-only invitation can grant
  operational roles, never the owner role. Staff identity requires live provider
  session + confirmed authoritative membership + matching active profile and
  either email verification or operator-enrolled identity. The latter is **not**
  an Appwrite email-verification claim. Admin-issued activation works with no SMTP;
  the administrator must transfer codes privately and validate recipient identity.
- Candidate/employer creation uses a real Appwrite account. Their independent
  HttpOnly session cookie is validated on every request, and the portal type
  is established in a private server-owned profile row. No email-based linking
  to existing leads, no staff privileges, and no employer visibility of candidates.
  Profiles can be edited; self-reported account email remains unverified.
  Role intent is reserved before Auth account creation; orphan login is denied,
  requiring operator reconciliation, never email-based linking.
  No reset UI until the mail provider works.

## Routes

| Route | Purpose |
| --- | --- |
| /portal | Choose candidate, employer or staff sign-in |
| /admin/login | Owner and staff sign-in redirect |
| /workspace/login | Staff sign-in |
| /workspace/activate | One-time operator invitation + password setup |
| /admin | Owner-only staff directory redirect |
| /workspace | Role-scoped staff dashboard |
| /workspace/staff | Owner directory, staff invite, suspend/reactivate |
| /workspace/system | Owner-only readiness checks |
| /portal/candidate/login | Candidate sign-in |
| /portal/candidate/register | Candidate account creation |
| /portal/candidate | Private candidate profile and gated application activity |
| /portal/candidate/intake | Gated canonical recruitment onboarding |
| /portal/employer/login | Employer sign-in |
| /portal/employer/register | Employer account creation |
| /portal/employer | Private employer/company profile and own hiring requests |
| /portal/employer/intake | Gated hiring request |

## Verification and recovery

Unit tests cover shared-key opt-in, fail-closed legacy credentials, operator
enrollment, invitation expiry and role restriction, UID-bound portal profiles
and denied cross-role access. `tests/integration/account-portals-smoke.mjs`
is an explicit synthetic-account write smoke (requires exact project confirmation
and operator approval); it cleans up only its test identities and their rows.
Never run against another organization's or live customer project. Rate-limit
buckets expire normally. No email/ATS acceptance or real customer testing
is implied. Configure actual SMTP and retest password reset, then enable MFA
and review access before a full production recruitment launch.

## Roles / RBAC + ABAC

Six staff roles plus the two external portal types (eight in total). An owner
has staff administration; owner + manager is the initial founder grant.
Manager handles approved team operations, recruiter assigned records only,
verifier assigned consented checks, publisher approved jobs only; finance
can enter its workspace and read/record external invoices and receipts only
when the separate v10 commercial process and staging gates are enabled.
Actual placement confirmation is manager-only, with independent finance actor
for the invoice. Finance has no candidate profile or contact access. Candidate
and employer can edit their own UID-bound profiles and, after the separately
gated v8 release, submit and track their own recruitment activity. Manager approval and
publisher publication are independent actors. No self-service elevation or
implicit owner access to protected operational records. Tests exercise the
complete pure staff allow/deny matrix and external portal scope.

See [Phase 8](PHASE_EIGHT_REMEDIATION.md) for new gates, UID-based workflows,
provider acceptance requirements and remaining gaps.

Phase 9 adds `/portal/[kind]/privacy`, `/portal/employer/organizations`,
`/workspace/organizations/[id]/access`, and staff reissue/role replacement,
with separate staging attestations. See [account governance](PHASE_NINE_ACCOUNT_GOVERNANCE.md)
for exact limits, verification and safe reconciliation.

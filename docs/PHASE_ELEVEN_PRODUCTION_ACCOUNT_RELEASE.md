# Phase 11 — production account pilot and Appwrite reconciliation

## 30 December 2026 operator action

The owner explicitly authorized a complete data/Auth reset on the dedicated
AEC Guild project (including the former founder account), with schema,
database, storage buckets, staff team and Vercel project preserved. Prior
inventory: 25 tables, 44 rows (42 rate buckets, one staff profile, one invite),
three Auth users, one staff membership and no uploaded files. The exact
inventory was deleted and re-queried: zero rows, users and memberships.
No other project or infrastructure was modified.

The self-hosted Appwrite 2.8.0 endpoint responded. Using the supplied
server credential in an isolated operator process, compared every table,
column and index with the v10 manifest. Existing tables were enabled with
empty ACLs and row security. An explicit enabled-private migration policy
preserves that operator choice without granting ordinary SDK permissions.
Added four tables, four optional columns and three indexes, then verified
all 29 table snapshots with exact fields/indexes. No destructive schema
changes. The default for new projects remains disabled-private tables.
The migration now preflights the full inventory and bulk-creates only absent
tables rather than repeatedly fetching unchanged columns. Use the explicit
`--enabled-private-tables --confirm-project=<project-id>` policy for this
existing installation; no automatic permission changes.

A fresh founder account was provisioned with the user-specified email,
confirmed owner + manager memberships and private enrolled, active profile.
No password or activation code in Git. The operator will set/reset the
password directly in Appwrite Console. SMTP and MFA remain deferred.

## Direct staff access

- Owner-only POST /api/v1/staff/create, exact form fields and same-origin,
  durable quota, approved role only (not owner), strong initial password.
- Private inactive reservation and lock precede provider Auth and Team writes.
  Only exact confirmed membership + transactional profile/audit promote to
  active. Ambiguous failures leave an inactive reservation and/or lock for
  operator resolution, not automatic account adoption or privilege escalation.
- Owner staff directory has a direct creation form; staff password-only
  sign-in. No public staff registration. Activation and invite POST endpoints
  are retired (410 under configured auth); old activation GET redirects to login.
  Historical internal invitation primitives/schema are preserved for additive
  compatibility, but no reissue route is offered. Password reset is a Console
  operator action, not an email or activation flow.
- Staff replacement login attempts to revoke an existing browser session
  after the new identity is confirmed; no cookie or provider secret is logged.
- Production authenticated form navigation canonicalizes aliases to the
  configured HTTPS origin, without redirecting POSTs, APIs or previews.
  Strict request origin checks remain.
- Signed-in staff see role-specific capability cards. Unreleased modules
  are explicitly labeled setup required rather than linked or falsely
  operational. Role and resource authorization remain server-side.

## Verification boundary

Real founder HTTP login on the preceding production deployment returned
303 to workspace; workspace, staff directory and lead list returned 200
with the founder marker and no-store. The latest source is verified
separately before redeploy. Actual role tests use exact temporary identities
and clean up those identities; retain security audit evidence and rate
buckets. See status for results.

Anonymous intake, consent-dependent recruitment, verification, publishing,
and commercial transactional release require separate approved procedures
and staging acceptance; do not infer those attestations from schema readiness.
No new email provider, automatic financial process or broad table grants.

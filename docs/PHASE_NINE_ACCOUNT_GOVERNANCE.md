# Phase 9 — account governance, employer tenant ABAC and staff lifecycle

30 December 2026. Incremental remediation of AEC-03, AEC-08, AEC-09 and
AEC-10, building on Phase 8. This is not a release or a privacy/legal compliance
certification. Source and synthetic tests only. See STATUS.md for measured results.

## Changes and boundaries

| Audit finding | Implemented in source | Still open |
| --- | --- | --- |
| AEC-03 employer tenant ABAC | Explicit manager-attested organization membership, staff register, revoke, read-only employer projection | Real provider/identity and company-authority UAT; multi-mandate company consolidation; formal invitation/re-enrollment lifecycle |
| AEC-08 privacy | Own-account ordinary recruitment/hiring processing and marketing consent withdrawal, immutable ledger/audit and subject revision fence; accessible even if intake is off | Approved privacy and retention/deletion policy; specific introduction/verification consent, data correction/deletion and evidence governance remain separate staff-reviewed processes |
| AEC-09 invite partial failures | Reserved inactive UID before Auth, provider-confirmed membership, token hash + audit transaction; reissue only pending confirmed members; shared exclusive lifecycle lock | Operator reconciliation of ambiguous initial provisioning/lock failures; non-destructive recovery runbook and real provider test, no automatic account adoption |
| AEC-10 staff lifecycle | Suspend→review handoff→replace one operational role→reactivate; sessions revoked, owner/self/foreign/pending denied | Actual assigned-record handoff, multi-role editing, owner succession, full directory pagination, legacy verified-but-not-operator-enrolled staff reconciliation |

## File and route structure

- `src/server/portals/account-scope.ts`: canonical account/receipt ownership
  checks use team, Auth UID, server-derived deterministic IDs and no grants.
- `src/server/portals/privacy.ts`: self-service withdrawal of the exact owned
  scope; strict ledger state, deterministic event ID shared with staff route,
  subject revision conflict fence, audit, rollback and post-commit read. Empty or
  malformed ledger is not proof of revocation. No automatic re-grant or deletion.
- `/portal/[kind]/privacy` and `POST /api/v1/portal/[kind]/privacy`: strict form,
  origin, current role, confirmation and separate durable quota. Candidate
  revokes canonical profile processing or marketing. Employer revokes a specific
  account-owned request; organization membership does not allow withdrawal for
  someone else. Existing staff privacy channel remains available.
- `src/server/organizations/access.ts`: manager-only grant and revoke with
  exact source employer receipt, qualified or converted lead, active request
  consent, approved organization and explicit independently verified authority
  review reference. No matching by email/domain or using candidate accounts.
  Multiple employer UIDs can have separate memberships. Revoked grants are
  immutable; no implicit re-grant. A member gets only approved/activated mandate
  titles, states and openings, not candidate identity, contacts, internal IDs,
  agreement references, private notes, financial or verification data. Every
  request rechecks membership, team, source consent and parent relationships.
  Withdrawing source processing consent removes organization projection access;
  revoking membership does not invalidate the user's own separate request history.
- `/workspace/organizations/[id]/access`, `POST /api/v1/staff/organization-access`,
  `/portal/employer/organizations`: staff register and scoped portal projection.
  Register is limited to 50 members, portal to 20 orgs and 25 mandates per org;
  oversized portal reads deny rather than silently disclose incomplete results.
- `src/server/auth/staff-lifecycle-lock.ts`: unique target UID lock serializes
  provisioning, activation, reissue, suspend/reactivate and role replacement
  once v9 staff lifecycle attestation is set. Invalid activation codes cannot
  acquire a lock. Unknown outcomes retain lock (no expiry or steal).
- `src/server/auth/staff-provisioning.ts`: new inactive profile reservation,
  audit, create Auth account at exact reserved UID, confirm team membership,
  store only invite hash/expiry plus audit, confirm receipt before showing code.
  Duplicate email check and provider uniqueness; no adoption of existing users.
- `src/server/auth/staff-lifecycle.ts`, `POST /api/v1/staff/lifecycle`:
  owner-only replacement of pending invite; known previous token becomes invalid.
  Single operational role replacement requires suspended, enrolled account and
  explicit assignment-handoff attestation; status remains suspended. Provider
  membership is reread and audit recorded. Owner role never granted or modified,
  self changes denied. Assignment handoff is operational review, not automatic
  transfer of existing workloads. Staff directory shows controls only when
  applicable. No secret token in URLs or logs.

## Schema and gates

`009-account-governance.json` adds only two private server-only tables:
`organization_memberships` (unique team–org–UID and read indexes) and
`staff_lifecycle_locks` (unique UID row, nonce, team, operation and timestamp).
27 total tables. No destructive migration or live writes. New variables default
false: `AEC_PORTAL_PRIVACY_STAGING_VERIFIED`,
`AEC_ORGANIZATION_ACCESS_STAGING_VERIFIED`, `AEC_ORGANIZATION_ACCESS_ENABLED`,
`AEC_STAFF_LIFECYCLE_STAGING_VERIFIED`. Portal privacy requires prior v8 account
schema attestation but not processing enablement; organization grants require
v9, v8 and recruitment gates. Organization revocation remains available when
normal access is disabled. Phase 7 password-only pilot is unchanged until v9
staff attestation. Keep the staff attestation enabled once released (do not
bypass lifecycle locks by toggling it off). MFA/SMTP explicitly deferred by owner.

## Safe operator reconciliation

1. Use only an isolated staged project and confirmed credentials. Back up,
   review `pnpm appwrite:plan`, run read-only migration inventory, apply
   additive schema by explicit project confirmation, compare direct permission
   denial on known records and exercise provider transactions/concurrency.
2. On staff lifecycle `busy`/`unconfirmed`, do **not** delete the lock blindly
   or retry by creating another account. Confirm exact UID/team, nonce,
   operation and timestamp, provider user and confirmed memberships, inactive
   profile, existing invite hash/expiry (never print it) and audits. A lock may
   remain after a lost or delayed response. Verify no active request can still
   write; if unresolved, keep suspended and escalate. Only after operator
   verification and documented reconciliation of the exact operation may the
   exact lock be removed in Console by authorized operator. No auto-prune.
3. For an initial invite with a reserved UID but missing Auth or membership,
   inspect actual state and confirm recipient identity/role; no email-based
   adoption. Initial partial provisioning does not have an automated resume
   path yet. If confirmed membership and pending inactive profile exist, the
   owner can use reissue after the lock has been safely reconciled.
4. Test old/new codes, concurrency with activation and reactivation, session
   revocation, owner/non-owner/foreign-team/role injection, actual provider
   optimistic transaction conflict, employer A/B membership/consent change,
   withdrawal while ingestion disabled, and no private data on direct reads.
   Verify manual privacy policy, company-authority approval and operational
   handoff. Production feature gates are not staging approval substitutes.

No real Appwrite schema update, account creation, consent withdrawal, role
change, organization grant, production configuration, or deployment executed.

# Appwrite schema — migrations 001–010 (Phase 10)

`001-phase-one.json` is the executable, versioned Release-A schema. Fifteen tables
are defined, with required/bounded typed fields and query indexes.
`002-phase-two.json` adds optional columns and indexes to five existing tables
for receipt links, duplicate hints, consent withdrawals and notification leases.
`003-phase-three.json` adds seven private CRM/ATS tables plus optional
revision/reason fields and supporting indexes for professionals, follow-ups
and consent.
`004-phase-four.json` adds job approval, expiry, revision and application review
fields and query indexes to two existing tables.
`005-phase-five.json` adds one private verification_checks table and
optional document workflow columns/indexes.
`006-phase-six.json` adds the team/status privacy withdrawal index. `007-portals.json` adds the two private account/invite tables and
operator enrollment. `008-portal-recruitment.json` adds optional UID links,
a public job title snapshot and three account-scope indexes.
`009-account-governance.json` adds two private tables for verified employer
organization membership and durable staff lifecycle locks.
`010-commercial.json` adds two private commercial case/event tables; the merged v10 schema has 29 tables. All ten manifests
are merged by the application migration script; no Appwrite server installation
or upgrade. Additional
additional recruitment, organization, commercial and verification features are deferred
to their workflow migrations (see `docs/MASTER_PLAN.md` §5). Public forms remain gated until staging verification and approval.

By default tables are created disabled for ordinary SDK users, with empty table
permissions and row security enabled. For the existing AEC Guild enabled-private
installation, explicitly pass `--enabled-private-tables --confirm-project=<id>`
when checking/applying migrations: tables remain enabled but strictly empty ACLs
and row security are required. No table permission edits occur. Direct known-ID
client denial must be tested; enabled does not mean public.
Runtime-created rows explicitly grant no client permissions. All data access
runs through Next.js server repositories and purpose-specific policy. No public
tables, broad permissions, sample accounts, real customer data or secrets.

- `pnpm appwrite:plan`: offline manifest validation and inventory.
- `pnpm appwrite:migrate`: read-only check of configured development project;
  reports missing resources and rejects drift.
- `pnpm appwrite:migrate --apply --confirm-project=<exact-project-id>`: additive
  provisioning after reviewing the read-only check. Columns/indexes are polled
  until available; drift aborts rather than modifying or deleting existing schema.
  If interrupted, inspect and rerun; partial additive changes may already exist.

Backend compatibility, access denial, migration replay and quotas are unverified
without a real isolated project. See [setup](../../docs/APPWRITE_SETUP.md).

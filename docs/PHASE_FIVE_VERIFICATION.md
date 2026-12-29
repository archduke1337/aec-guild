# Phase 5 — independent checks, private evidence and notification operations

Implementation v0.6.0, on top of the merged Phase 4. The existing self-hosted
Appwrite deployment remains unchanged. Vercel/Next.js, HeroUI, staff SSR and
the offline-only PWA remain the architecture. No guest accounts, real candidate
data, live provider sends, server installation, migration or deployment.

## Verification workflow
- A manager opens a reviewed/active, recruitment-consented candidate and
  records an independently verified **specific** verification consent, with
  approved policy version, opaque internal evidence reference, purpose (one of
  education, employment, skills, portfolio), confirmed assigned verifier and
  validity (max 90 days, UTC stored / IST displayed). The verifier must be a
  different account; verified membership and active staff profile are queried
  from the manager's current session. Actual verifier identity is resolved
  again on access. Do not use Aadhaar/PAN/identity numbers as reference IDs.
- Atomic check + scoped grant + audit/receipt, with candidate revision fence.
  One current pending/reviewing/verified check per candidate/type. Duplicate
  operation replays; changed payload or stale revision conflicts.
- Assigned verifier sees a purpose-limited candidate name/discipline (not full
  contact profile) only while both general and scoped grants are valid.
  Pending → reviewing → verified / failed / inconclusive. Review method must
  match type: issuer confirmation, employer confirmation, approved assessment,
  documented portfolio review. Unable-to-verify can only be inconclusive.
  An independent approved evidence record and explicit attestation are
  mandatory. File optional; neither a PDF signature, CV nor a clean malware
  scan proves qualification. The human review methodology is not automated.
- Manager/recruiter see only permitted individual status; recruiter sees
  current verified checks on assigned candidate record. No overall badge or
  public candidate directory; no employer disclosure. Assigned verifier alone
  can see raw evidence record/reference and clean file by default. Manager
  cannot download without also being the assigned verifier.
- Consent expiry/status checked fresh; policy-version rotation restricts old
  checks. Corrections use manager revoke/cancel with a verified reference and
  event reason. Specific consent withdrawal creates append-only withdrawal,
  revokes access even after completion/expiry/general consent withdrawal,
  preserves historical outcome metadata for restricted operations. New check
  requires new specific consent; no overwrite of original evidence/outcome.
  Previously exported copies cannot be technically recalled; retention/erasure
  are approved operations, not automatic deletion.

## Access (deny by default)

| Operation | Manager | Assigned verifier | Assigned recruiter | Other staff/guest |
|---|---|---|---|---|
| Create/assign check | Team | No | No | No |
| Check queue and details | Team metadata | Assigned + grants | No | No |
| Current check summary on candidate | Team | No full candidate profile | Assigned, verified only | No |
| Start/complete | Only with verifier role, independently assigned | Assigned + grants | No | No |
| Private evidence upload/download | Only if independently assigned verifier | Assigned + grants/scan | No | No |
| Correct/revoke/verified specific withdrawal | Team | No | No | No |
| Intake delivery monitor/reschedule | Team | No | No | No |

All role and team claims are resolved on server; URLs are not access grants.
Managers see restricted candidate placeholder when grants are invalid. No
private data or portfolio/evidence is cached; no raw error or file name
supplied by the candidate is logged or returned.

## Optional private PDF evidence
The independent checking workflow works with an approved external evidence
reference instead of an upload. Uploads are separately disabled by default.
Only assigned verifier during reviewing, only one PDF up to 3 MiB, on a
purpose-limited staff API. Raw PDF request body (not a multipart or general
anonymous endpoint), exact MIME, actual streamed byte limit, header and EOF
preflight. The server assigns deterministic document/file ID, fixed filename
`evidence.pdf`, approved private bucket and SHA-256. No client-supplied bucket
or permissions. Runtime checks bucket enabled/fileSecurity/empty permissions
and size/extension restrictions; every file has empty permissions.

Storage is not in the TablesDB transaction:
1. Transaction reserves metadata `pending_upload`, links check, increments
   candidate/check revisions and records audit. No readable file yet.
2. Create immutable storage file ID; confirm actual recorded size, empty
   permissions, completed chunks, downloaded bytes and SHA-256. Errors or
   ambiguous responses never acknowledge a false upload.
3. Fresh scoped/grant check, transaction transitions to `quarantined` and
   records audit. Same bytes resume an interrupted reservation; different
   content conflicts. If grants revoked during upload, pending private file
   may remain; operator must reconcile according to approved retention policy.
4. Separately authorized scanner worker reads quarantined exact bytes only
   while grants are active; verifies structural/parser result, rejects
   encrypted/interactive/embedded content using qpdf JSON v2 graph and uses
   ClamAV malware scanner. Scanner unavailable, timeout or malformed output
   leaves quarantined; scanner rejection remains private. Transaction writes
   document/check/candidate revision fences, result and HMAC attestation bound
   to digest/size/file and scan timestamp. This is risk reduction, not proof
   a PDF is safe. Use hardened isolated scanner and safe staff viewer.
5. Before verified/failed outcome, linked file must be clean with valid
   attestation; before download, verify assignment, both grants, expiry,
   current bucket+metadata/permission state, exact byte hash and fresh
   post-fetch facts, then audit and return attachment/no-store. No public
   URLs or inline preview. Revocation after response begins cannot recall
   transmitted bytes. No manual override of scanner result.

### Staging and scanner operator
- Configure a **separate staging project** on the existing Appwrite instance,
  verify pinned SDK compatibility, table transactions and permissions and
  approved privacy/verification policy. Review `pnpm appwrite:plan` then
  `pnpm appwrite:migrate` read-only; only use additive
  `pnpm appwrite:migrate --apply --confirm-project=YOUR_STAGING_PROJECT_ID`
  after explicit operator approval. Rerun read-only.
- Create a dedicated restricted verification bucket; enable file security,
  no bucket/client grants, maximum 3145728 bytes, only pdf extension; verify
  server key operations and anonymous/ordinary session denial. Do not use
  public assets/intake bucket. Project-bound keys are separate (runtime rows;
  evidence server buckets.read/files.read/files.write; operator scanner
  buckets.read/files.read/rows.read/rows.write, exact labels per version).
- Independent random `AEC_VERIFICATION_HMAC_SECRET` and
  `AEC_EVIDENCE_SCAN_SECRET` (32+ chars), stored in ignored environment or
  appropriate deployment secret manager. Scan secret shared only with
  approved scanner and runtime; never put scanner key in Vercel. Enable
  `AEC_VERIFICATION_ENABLED`, `AEC_VERIFICATION_STAGING_VERIFIED`,
  `AEC_VERIFICATION_CONSENT_APPROVED` with approved version only after real
  staging UAT. Separate `AEC_EVIDENCE_UPLOADS_ENABLED`,
  `AEC_EVIDENCE_SCANNER_VERIFIED` remain false pending scanner/storage UAT.
- On approved isolated operator host with patched qpdf (JSON v2), ClamAV and
  updated signatures, resource limits, no unnecessary network access, secure
  temporary directory, disk cleanup and monitoring; do not run parser on
  production Vercel functions or install anything on user's Appwrite instance.
  Configure dedicated key in ignored `.env.scanner`. Plan fetches metadata
  only, apply max ten files; confirm project, gate and scanner verification.
  Run repeated batches as needed; no schedule provisioned.

```sh
pnpm appwrite:scan-evidence --plan
pnpm appwrite:scan-evidence --apply --confirm-project=YOUR_STAGING_PROJECT_ID
```

For apply set `AEC_EVIDENCE_SCAN_WORKER_ENABLED=true` in operator environment.
The worker also requires verification enabled, staging verified, consent approved,
valid policy version, evidence uploads enabled and scanner verified; plan is read-only.
Validate actual qpdf JSON shape and executable options against installed
versions, approved structural/malformed/oversized/active-content/malware
fixtures, stale signatures, timeouts, storage rollback/retry and concurrent
withdrawal. Temp files use restrictive local permissions and normal cleanup;
reconcile abnormal process termination. Retention, pending/reservation cleanup,
authorized physical deletion, backup purging and legal holds must be approved
and run by the data-protection owner. No automatic destructive cleanup. If
scanner is not commissioned, continue manual reference-only checks with
uploads disabled.

References: [qpdf JSON v2](https://qpdf.readthedocs.io/en/11.3/json.html),
[qpdf command-line options](https://qpdf.readthedocs.io/en/latest/cli.html).
Actual qpdf/ClamAV executables and malware-engine behavior not verified here.

## Notifications
Manager-only `/workspace/notifications`: team-valid intake outbox rows,
generic channel, state, attempts and next eligible time. Existing Phase 2
dispatch worker is unchanged. Only staff email `retry_wait` due to no
approved recipients may be made eligible earlier after recipient correction;
strict attempt/schedule compare, no reset, no direct provider send, atomic
audit and retry receipt, same provider identity. Leased, rate-limited,
guest, permanent/partial/ambiguous cases are not blindly retried. Provider
status is not inbox delivery. Verifier assignment visible in authenticated
work queue; no new external assignment emails or push subscription.
Web Push/Appwrite Push, device binding, logout revocation, actual provider
testing and physical-device tests remain pending explicit approval and
configuration; no phantom auth accounts or hidden push registration.

## Architecture
| Path | Role |
|---|---|
| `appwrite/schema/005-phase-five.json` | 23 private tables consolidated; new verification_checks, additive document fields |
| `src/config/verification-env.ts` | Separate verification, evidence and notification gates |
| `src/domains/verification/*` | Strict commands, scoped state, PDF preflight and attestation |
| `src/server/verification/data.ts` | Purpose-limited candidate/ledger/assignment checks |
| `src/server/verification/commands.ts` | Atomic lifecycle, scoped consent, correction, receipt, audit |
| `src/server/verification/files.ts` | Bounded PDF, reservation/quarantine, clean download |
| `src/server/verification/views.ts` | Minimal staff views and candidate summary |
| `src/app/(staff)/workspace/verification/` | Verification queue and detail |
| `src/app/api/v1/staff/verification/` | Validated same-origin commands and evidence route |
| `scripts/scan-verification.mjs` & `evidence-scan-policy.mjs` | Operator scan adapter, conservative parser policy |
| `src/server/notifications/monitor.ts` | Safe outbox monitoring and reschedule |
| `src/app/(staff)/workspace/notifications/` | Manager delivery list |
| `tests/unit/verification*.test.ts`, `tests/unit/notifications.test.ts` | Modeled transaction/storage and HTTP policy tests |
| `tests/e2e-verification/` | Desktop/mobile loopback fixture UI, writes intercepted |

## Release limitations
No actual staging Appwrite schema/bucket, scanner binaries, provider deliveries,
external consent verifier, real data, backup restore or Vercel deployment
verified. Tests use modeled transactions, synthetic buffers and a loopback
fixture—not an actual malware engine. No anonymous CV/JD upload, identity
document collection, aggregate verification badge, public evidence, automated
scoring, active push or self-service portal. The prior Phase 3 terminal scoped introduction withdrawal restriction was corrected in Phase 6; see the Phase 6 audit. Real consent methodology, reviewer competency, retention, cleanup,
staging conflict behavior, scanner/device QA and final security/UAT required.

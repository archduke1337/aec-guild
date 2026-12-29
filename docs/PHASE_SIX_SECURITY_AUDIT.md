# Phase 6 — critical security and integration audit (v0.7.0)
Date: 29 December 2026. Scope: Phase 1–5 merged source, Next.js route groups,
React/HeroUI UI, server-only SDK, Appwrite manifests and operator scripts,
test fixtures, PWA, CI and Vercel deployment configuration. No live attack,
server installation, data migration, actual candidate record, external
notification, or production deployment was performed. This is a maintainer
source and modeled-integration audit, not an independent penetration test.

## Findings and fixes
Severity is release-engineering priority, not a CVSS rating. H=high, M=medium,
L=low. “Fixed” means source remediation and local regression evidence; real
provider/browser integration and independent security approval remain separate.

| ID | Priority | Finding / root cause | Remediation | Evidence |
|---|---|---|---|---|
| S6-01 | H | Scoped employer introduction withdrawal rejected terminal stages and required ongoing candidate/employer processing. Disabling recruitment also disabled withdrawal. | Manager-only privacy metadata path checks deterministic submission, share and exact grant, then appends withdrawal and revokes share atomically even after terminal stage, expiry, general withdrawal or feature suspension. Existing history unchanged. Separate queue excludes names and contacts. | Recruitment and route regressions; desktop/mobile privacy queue |
| S6-02 | H | ATS parent consent, ownership, readiness and share state were read-only dependencies in transactions; a concurrent withdrawal/hold could commit against another row. | Explicit revision write-fences for read dependencies (lead, candidate, requirement, submission, share) not already changed. Existing fences on general withdrawal and job application retained. No claim of conflict detection until real staging smoke. | Modeled concurrent withdrawal and pause rollback, hire capacity and usual stage tests |
| S6-03 | H | Existing job application review, edit/approve and ATS link to existing submission did not fence all affected parent records. | Fence candidate, employer and mandate revisions; existing submission link fences its revision. Conflicts retry via same command receipt and refresh UI. | Job review vs withdrawal, job application/closure, ATS conversion |
| S6-04 | H | Browser cookie capped age, but raw provider session replay was not independently age-checked server side. | Fresh current provider session, UID match, absolute deadline from provider creation/expiry; enforce MFA factor time and no truncated/duplicate membership. | Auth suite: expired/overage, wrong user, membership truncation |
| S6-05 | H | Production could enable staff auth without enforced MFA; intake could enable while staff auth was disabled. | HTTPS production builds require MFA (including Vercel; do not rely only on system env exposure); intake requires working configuration gates for staff auth; same-stack secret/key separation checks; no feature flags automatically enabled. | Auth/intake config and route regressions |
| S6-06 | M | Old introduction notice could remain valid after policy change; general grant parser ignored scope info and future dates. | Require current approved intro notice for processing, strict ledger and approver binding; deny future or scoped generic grant, same restrictions in workers. Withdrawal retains historic policy. | Old policy, tampered scope, future grant cases |
| S6-07 | M | Interview prerequisites accepted same submission ID without matching mandate/owner in list; malformed route IDs could reach SDK. | Check parent and owner linkage, validate IDs before privileged reads. | Recruitment state and scope regression |
| S6-08 | M | CSP only restricted framing/base/objects; nonhydrated file form could default to GET. | Restrict scripts/frames/connect/style/font/image/worker/manifest to app and approved Turnstile origin; same-origin form only, no object/base, PDF sandbox header; evidence fallback POST rejected unless approved PDF protocol. Static Next inline scripts/styles still allowed; strict nonce CSP is residual. | Browser CSP/hydration checks, evidence API tests |
| S6-09 | M | Auth form parser allowed encoded bodies and duplicated MFA/recovery parameters; session setup could throw outside guard. | Reject compressed bodies/extra and duplicate sensitive fields, move session client setup into guarded handler. | Form/route regressions |
| S6-10 | M | Clean scan attestation could predate upload / be future-dated; worker general consent check lacked scope/date constraints. | Reject impossible timestamps; exact hash/attestation checks retained. | Verification buffer/attestation and forged state tests |
| S6-11 | M | Outbox worker applied without verification attestation, could finalize a malformed or reassigned event during reconciliation; duplicate membership ambiguity. | Require verified outbox gate on apply and project confirmation, validate exact lease/event/provider identity and unique eligible membership; retain no blind retry. | Existing outbox policy tests + syntax/default-disabled checks; real message semantics unverified |
| S6-12 | M | Migration read-only success could be misread as complete; provisioning key reuse and partial table-denial smoke. | Strict staging-only --verify checks no missing items, disabled database drift; all 23 table read-denial checks for session and anonymous, optional private bucket; key separation; normalize accepted trailing endpoint slashes; add privacy team/status index (v6). | Offline plan and syntax checks; live smoke pending |
| S6-13 | L | Offline fallback searched all origin caches, not only AEC cache. | Versioned shell-only cache, unauthenticated shell fetch and namespace-scoped fallback. | Public PWA desktop/mobile checks |
| S6-14 | M | CI lacked an advisory and schema plan gate. | Add pnpm audit high-severity build gate and offline schema plan before lint/types/test/build. | Local dependency scan and CI definition |

## Source review coverage and residual findings
- **Auth + API:** session cookies, MFA, recovery, exact same-origin writes, bounded
  JSON/forms/PDF, strict schemas, authorization policy. Auth provider outage stays
  fail-closed; the provider owns recovery/session invalidation. True factor
  enrollment and revoked-role behavior must be tested. DB and Auth membership
  services cannot be atomically fenced together; use least privilege, promptly
  revoke sessions and validate provider race behavior.
- **CRM / ATS / jobs / verification / privacy:** team+owner joins, separate
  approval/publication, precise consent, exact receipts, scope, status and expiry.
  Revision bumps on related records intentionally cause more stale forms and
  contention; refresh and retry, never ignore conflicts. Data model has separate
  history/grants and no global badge. Privacy list uses opaque retained IDs;
  verify candidate identity through approved procedure, communicate withdrawal
  to previous authorized recipients as required, never use queue as directory.
  With all auth/schema/config unavailable use documented offline operator privacy
  procedure; do not re-enable processing only to handle a withdrawal.
- **Intake:** challenge, exact origin, durable rate limits, separate grant,
  no ghost accounts, transactional receipt/outbox. Global limiter finite and
  fail-closed, so deliberate quota exhaustion may affect availability: load,
  rate, WAF and operational alerts still required. No anonymous PDF/CV/JD.
- **Files/workers:** private per-check bucket, bounded PDF, parser/malware
  fail-closed, signed exact bytes and restricted download. Real qpdf/ClamAV,
  signatures, isolation, storage permissions and abnormal cleanup not tested.
  Guest sending remains disabled until provider and consent procedure verified;
  a provider send cannot be rolled back by a database withdrawal. In-flight
  external sends/revocations require documented reconciliation.
- **Frontend/PWA/SEO:** inspected public and staff route groups, form fallbacks,
  external links, responsive labels, no-store headers, metadata and SW
  shell-only policy. Browser emulation is not physical installation or complete
  WCAG review. Static inline scripts/styles remain allowed in CSP for Next
  hydration/HeroUI; future strict nonce/hash CSP and full accessibility,
  real Turnstile, BFCache/device/logout checks remain release tasks. Preview
  stays noindex; approved privacy notice, brand, company data and job listings
  required before indexing.
- **Data/provisioning/dependencies/ops:** inspected versioned manifest, private
  tables, indexes and additive migration, no keys in source; schema audit
  checks expected fields/indexes, not an exhaustive inventory of unrelated
  tables. Runtime keys are project-level and must not share a production project
  with another product. Advisory scan is point-in-time, not proof of absence of
  unknown vulnerabilities. Retention/backup restore, security logs/alerts,
  rate/latency tests, production Vercel project and UAT remain unverified.

## Staging acceptance (operator, never the live server/project)
1. Record existing Appwrite version and corresponding SDK compatibility. Create
   isolated staging project/database/staff team on the existing server; use
   synthetic records only. Provision dedicated API keys as in APPWRITE_SETUP.
   Verify HTTPS, time sync, private project, environment isolation. Do not
   share credentials in GitHub, logs or chat. No production secret in previews.
2. `pnpm install --frozen-lockfile`; `pnpm appwrite:plan`; configure ignored
   `.env.local` and `.env.provision`. Read-only `pnpm appwrite:migrate`, review
   drift and take a recoverable staging backup. Only the authorized operator
   runs additive `pnpm appwrite:migrate --apply --confirm-project=STAGING_ID`.
   Rerun after completion; set `APPWRITE_TEST_PROJECT_ID=STAGING_ID`;
   `pnpm appwrite:migrate --verify --confirm-project=STAGING_ID` must return
   changes=0. Never delete or reset a table to fix drift.
3. Use isolated test credentials in ignored `.env.integration`:
   `pnpm test:integration` (all table list denials; optional bucket checks),
   `pnpm test:integration:intake`, `pnpm test:integration:recruitment`.
   Confirm transaction conflict/rollback with actual SDK and service version,
   test API row permissions and authenticated user with wrong role, wrong team,
   wrong assignment and revoked staff. Confirm synthetic cleanup. Enroll and
   test real MFA/recovery separately; test script uses only synthetic non-MFA
   account. Validate actual guest challenges, private bucket, real scanner
   fixtures and sandbox delivery; keep flags false until all prerequisites met.
4. Review every master-plan T01–T20 acceptance criterion. Run desktop/mobile
   and actual Android/iOS PWA; offline, cache, logout, back/forward, update;
   keyboard/contrast/touch target and screenreader QA; inspect no PII in RSC,
   caches, query URLs, logs, analytics or unauthorized SDK responses. Run
   controlled rate/concurrency/load and latency tests on staging only.
5. On Vercel configure Node 24 and pinned install/build; set exact staging
   APP_BASE_URL, protect preview access, separate env/keys. HTTPS production builds require
   `APPWRITE_REQUIRE_MFA=true`, approved policies and staff enrollment. Use
   Vercel preview smoke with the staging backend, not a production project.
   No deploy or flags enabled by this phase.
6. Approval: security/privacy owner confirms current consent and retention,
   applicant identity procedure, permission denial and provider behavior;
   owner confirms real staff UAT, backup restore and alerting. Do not release
   with unresolved high severity findings or unverified integration gates.

## Recovery and incident procedure
- Before modifying schema: record deployment commit, manifest version, Appwrite
  server version and verified backup/snapshot date. Use provider-supported
  consistent backup of DB, file storage and associated configuration; secure
  keys separately. Test restore to isolated staging; reconcile receipt, grant,
  transaction, file hash and provider message state without replaying deliveries.
  Operator must determine server-specific commands from documented deployed
  Appwrite version. Define RPO/RTO, retention and restore owner before release.
- For suspected access incident: disable affected processing/public flags and
  worker schedules, isolate preview, revoke impacted sessions and rotate scoped
  credentials; retain restricted audit and evidence, notify authorized owner.
  Preserve privacy-only withdrawal with validated configuration where possible.
- Roll back Vercel to previously verified deployment only after schema
  compatibility review. Additive v6 index can remain; do not drop production
  schema or restore over newer consent/withdrawal records. Stop publication/
  intake if backend compatibility is uncertain; reconcile before re-enabling.
- No actual backup, restore, credentials, alerts, production infrastructure,
  physical device or UAT have been supplied or exercised.

## References reviewed
- Appwrite transaction conflict behavior: https://appwrite.io/docs/products/databases/tablesdb/transactions
- Appwrite Messaging SDK reference: https://appwrite.io/docs/references/cloud/server-nodejs/messaging
- Cloudflare Turnstile CSP: https://developers.cloudflare.com/turnstile/reference/content-security-policy/
- Next.js Proxy: https://nextjs.org/docs/app/getting-started/proxy
- Vercel system environment variables: https://vercel.com/docs/environment-variables/system-environment-variables

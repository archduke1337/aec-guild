# Phase 10 — commercial pilot, inquiry operations and AEC Guild identity

## Scope and decisions (30 December 2026)

This increment addresses parts of the critical audit AEC-18 (ordinary inquiry
resolution), AEC-20 (empty finance role and no joining/receivable register),
AEC-32 (fixed staff directory cap), and AEC-34/35 (fragmented theme and PWA
brand). It does not approve commercial pricing, publish vacancies, turn on
public ingestion, provision production, send messages, or replace accounting.

## Brand and implementation

The supplied rose/ivory AEC Guild logo is preserved as an optimized WebP,
not a newly invented symbol. Its architectural emblem is reused for small
surfaces with a high-contrast burgundy background, and the smallest favicon
uses the central ionic column to remain recognizable at 16 px. Text/tagline
are not crammed into tiny icons.

| Asset | Dimensions / format | Bytes |
| --- | --- | ---: |
| public/brand/logo.webp | 768×768 WebP, full artwork | 16,782 |
| public/brand/mark.webp | 96×96 WebP, emblem | 2,262 |
| public/favicon.ico | 16/32/48/64 px multi-size ICO | 32,038 |
| public/icons/icon-192.png | 192×192 PNG | 6,783 |
| public/icons/icon-512.png | 512×512 PNG | 24,730 |
| public/icons/maskable-512.png | padded 512×512 PNG | 20,502 |
| public/icons/apple-touch-icon.png | 180×180 PNG | 6,035 |

Shared tokens in `src/styles/globals.css` define parchment (#fcf7f3), rose
(#e8b4b3), ivory (#fff1de), plum ink (#342429) and deep
burgundy (#633742). The original light colors are reserved for large
decorative areas, while text, form borders, focus and primary actions
use darker shades. Computed sRGB contrast ratios (not a full accessibility audit):
ink/paper 13.80:1, muted/paper 6.90:1, white/primary 9.74:1,
white/accent 7.81:1, control border/white 3.57:1. Marketing headings and wordmark use system serif;
functional forms and dashboards retain a readable sans serif. HeroUI
components inherit the brand accent. Public shell, sign-in/register,
candidate/employer portals, staff workspace, verification, privacy,
notifications and ATS pages use the same token vocabulary. Brand images
are local, served through Next Image; full logo is on the homepage. Mobile
theme color, web manifest, install icons, favicon, Apple touch icon and
offline page are aligned. The service worker still caches *only offline.html*,
excludes /admin as well as workspace/portal/auth/API, and increments its
shell version. No confidential or application content is cached.

## Commercial pilot architecture

| Layer | Source |
| --- | --- |
| Types, exact INR parsing, row invariants | src/domains/commercial/contracts.ts |
| Independent role and staged release gates | src/server/authorization/policy.ts, src/config/commercial-env.ts |
| Transaction and event ledger | src/server/commercial/commands.ts |
| Team-scoped, finance-minimal DTOs and audit | src/server/commercial/views.ts |
| SSR read views and controls | /workspace/commercial, /workspace/commercial/[id], hired submission detail |
| Strict origin/form/rate/session-protected mutation | POST /api/v1/staff/commercial |
| Additive manifest | appwrite/schema/010-commercial.json |

Manager confirms **actual** joining of an already hired candidate against
the same approved employer, filled mandate and accepted agreement reference;
the joining date must be within the activated mandate period through today
(IST), and the operator attests independently verified evidence and fee.
Hiring is not automatically revenue. A separately authorized finance user
records the external invoice reference and exact total due; they cannot be
the staff member who confirmed that placement. Finance records verified
external reconciliation references and actual INR receipts. Amounts are
positive bounded integers in paise, not floating-point accumulation.

Confirmed → invoiced → partially paid → paid (or invoiced → paid).
No automatic fees, taxes, invoice generation, PDF, checkout, money movement,
refunds, bank/card information or real accounting integration. Finance-only
staff see employer/mandate snapshots, opaque commercial IDs, dates, totals,
references and history, **not** candidate profile/contact/CV or employer
contact records. Managers and finance read only their own team's private
records. Owner/recruiter/verifier/publisher alone have no finance access.
Multi-role users must still satisfy independent actor separation.

One deterministic case per team/submission. Each mutation is a private
transaction containing the case, append-only event and audit, with exact
operation idempotency fingerprint, revision check, unique normalized
invoice/reconciliation reference per team/action, and parent read fences on
placement. Ledger rows are rechecked against total and sequence; malformed,
conflicting or unreconciled records deny changes. No success solely from
provider acknowledgement. Maximum 50 receipts per invoice; no manual edit,
replacement, void, credit note or reversal until a correction process is
approved. Do not collect personal details in references.

The new v10 manifest adds two server-only tables (29 total); no existing
row is rewritten by schema migration. Approve financial evidence, independent
reviewers, retention/reconciliation/correction and access procedure first.
In isolated staging apply the additive migration; exercise real provider
unique-index behavior, transaction conflict, rollback, denied client SDK
reads and manager/finance/foreign-team UAT. Read gate requires
`AEC_COMMERCIAL_STAGING_VERIFIED=true` and
`AEC_COMMERCIAL_PROCESS_APPROVED=true`; write gate additionally
`AEC_COMMERCIAL_ENABLED=true`; actual placement also requires recruitment
configuration. All default false. Never use a gate as a substitute for proof.
Existing password-only pilot and optional recovery remain unchanged.

## Operational improvements

Ordinary general/hiring inquiry can move new → in progress → closed via
manager-only exact-current-status, same-origin, rate-limited form. Requires
request processing consent and attestation, records status and audit in
one private transaction. Does not send email or silently close a privacy
withdrawal. Staff directory pages 25 records with a same-team validated
cursor, rather than showing only the first 50. The inquiry queue distinguishes
an empty page from absence of inquiries.

## Remaining decisions

- Independent real Appwrite staging/production integration, backup/restore,
  provider permissions/rate concurrency and browser/device UAT.
- Privacy correction/export/deletion/retention and complete candidate archive,
  reactivation policy; inquiry assignment and automated communications.
- Employer organization reuse/merge and manual partial account recovery;
  scoped search/pagination and performance across other repositories.
- Commercial replacement/correction/credit policy and accounting integration
  only after model validation; no automated revenue claims.
- Rotate the previously shared broad server credential; least-privilege
  keys remain recommended even in the explicit single-key pilot. No MFA or
  SMTP changes requested now. No production gates were changed.

See docs/STATUS.md for test results. Local tests use synthetic modeled
transactions and local built HTTP responses, not actual Appwrite or interactive
production UI.

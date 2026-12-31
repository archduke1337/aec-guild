# AEC Guild — Master Engineering Plan
**Version:** 1.0 · 27 December 2026  
**Delivery partner:** Zocav  
**Purpose:** Build-ready product, architecture, implementation and release specification.

## Current scope amendment — 1 January 2027

This document preserves the original planning baseline. Later approved work
supersedes the baseline exclusions below: candidate and employer email/password
accounts are implemented, Appwrite is self-hosted, and direct owner-managed
staff creation replaces invitation activation. MFA and SMTP remain deferred
at the owner's request. Phase 11 is an authentication pilot, not acceptance
of all recruitment, publishing, verification or commercial workflows.
See STATUS.md and PHASE_ELEVEN_PRODUCTION_ACCOUNT_RELEASE.md for evidence.
Historical schedules, proposed pricing and approval gates are not live claims.

## 0. Authority and scope

This plan consolidates the 14-page AEC Guild Website Blueprint (V1), the Competitive Intelligence & Business Strategy Report, and the subsequent project decisions. The original website's primary goal remains qualified employer requirements; the secondary goal is professional registrations. The project is now expanded to include a staff-operated recruitment workspace, a simple public job board, evidence-based manual verification and an installable PWA. These are product decisions from the planning discussion, not evidence of a signed statement of work. Public candidate/employer accounts and online payments are deliberately excluded from V1.

**Selected:** India; service-led hybrid recruitment; latest compatible stable Next.js + HeroUI + Tailwind + TypeScript; Appwrite Cloud (TablesDB, Auth, Teams, Storage, Functions, Messaging); Vercel; PWA. Use GitHub and pnpm as proposed engineering defaults. Confirm Cue Design reference and brand assets before styling approval.

**Rule of precedence:** written client-approved requirements > this plan's agreed scope > proposed details > implementation convenience. Record conflicts before coding. Do not silently reintroduce the original no-code stack, create a giant marketplace, or pursue a competitor's private architecture based on its public UI.

### Release slices

| Slice | Deliverable | Gate |
|---|---|---|
| A — Lead engine | Public site, two conversion forms, contact form, job listing if actual jobs exist, staff login and inbox, consent, notifications, PWA shell | End-to-end lead delivery and data security |
| B — Recruitment V1 | Organization records, active mandates, talent pool, assigned recruiter queue, job applications, ATS, documented verification, consented sharing record, follow-ups | Real workflow UAT and privacy controls |
| C — Operational enhancements | CMS, templates, deeper reporting, quotation/agreement references, operational invoice/payment and replacement tracking | Approved commercial process and capacity |
| V2 — Self-service | Candidate and employer accounts, organization membership, portfolio management, introductions, applications dashboard | Demand, security and operating model validated |
| V3 — Monetization/intelligence | Paid listings, subscriptions, candidate discovery, salary research, optional matching | Liquidity, commercial and financial validation |

A and B make up proposed V1. Release A earlier only if the client agrees and residual features aren't advertised. Do not promise full V1 by 31 December, the original blueprint's target; it is now 27 December and current implementation status is unknown.

### 1. Product requirements and measurable outcomes

- Employer-first site: visitor recognizes AEC recruitment and the hiring CTA immediately. Secondary CTA for professionals. Mobile-first. Avoid fabricated logos, testimonials, placements, salary data, verification badges, turnaround claims, or job listings.
- Employer form designed for about one minute: company, contact name/designation, work email, phone, role, openings, location, experience range, urgency; optional JD, compensation, employment type, project/software details. Collect detailed requirements during follow-up.
- Professional entry designed for about two minutes: name, email, phone, current city, discipline, relevant experience, availability; CV or portfolio link optional (departure from original mandatory CV, proposed to reduce friction). Collect preferred city, salary range, skills/project experience later.
- Job filters: discipline, city, experience, employment type, work arrangement. Only published, non-expired jobs; Apply uses shared professional form with server-derived job context.
- Contact form: name, email, inquiry category, message, optional phone. Visible approved phone/WhatsApp and email links across public pages.
- Staff: sign in, triage, assign, qualify, follow up, filter/search, screen, record verified evidence, link candidates to mandates, track stage changes, publish/close jobs, review failed deliveries, view permitted audit history.
- Confirmation: save first, show reference and next step, enqueue email and staff alert. Follow-up SLA proposed within 24 hours during agreed operating hours; not a public guarantee unless operationally approved.
- Candidate consent must distinguish recruitment processing, specific employer introductions, and optional marketing. No public candidate directory or automatic employer access. Candidate withdrawal/correction path available through contact/support.
- Original 90-day targets (planning baselines, not predictions): monthly visitors 1,500+, employer requirements 20+, registrations 300+, four role pages, six articles and five approved proof items. Measure qualified mandates, time to response/shortlist, shortlist-to-interview, offer acceptance, placements, repeat employers, retention, and cash collected.
- Commercial model: free candidate registrations/applications and pilot basic listings; employer-funded sourcing/managed recruitment. Proposed 8.33–12% annual CTC and INR 4,999–7,999 shortlist packages require commercial approval. No checkout/wallet/subscription until later. Use accepted terms and external accounting, not an unapproved full finance system.

## 2. Architecture decisions

### ADR-01 — Modular monolith
One repository, one Next.js deployment, route groups for public pages and protected workspace, domain modules and server-only data access. Split apps only after demonstrated isolation, independent release cadence or scaling need. No custom Express service, global client state library, ORM, microservices or search engine by default.

### ADR-02 — Platform and runtime
Resolve stable Next.js, React, HeroUI, compatible Tailwind and supported Node.js at initialization; inspect official installation docs and package peer dependencies; pin exact versions using lockfile and engines. Do not mix HeroUI v2/v3 APIs. Runtime Node.js for Appwrite server SDK operations, file validation and integrations. Server Components default; client components for actual interaction. Server Actions suitable for small trusted UI mutations; Route Handlers for multipart forms, downloads, webhooks and endpoints needing explicit HTTP behavior. No session read in public root layout.

### ADR-03 — Appwrite boundary
TablesDB, Auth and Teams are system of record for application data and user membership. Private bucket files are referenced by server-managed metadata. Functions run retries, cleanup and scheduled workflows. Appwrite Messaging for registered staff notifications; email provider setup and guest messaging exception below. Use per-request session client and separate scoped administrative clients; never expose API credentials. Business services enforce every sensitive policy before privileged operations. Server actions and Route Handlers are not implicitly safe.

### ADR-04 — Caching
Cache only known public content with explicit keys/invalidation; job closure/unpublish clears listings/detail/sitemap. Auth, workspace, confidential documents and personally identifying API response data are private/no-store; never share responses between tenants or users. Public projection DTO excludes internal IDs/notes/contact details. Public preview disabled or protected by deployment access.

### ADR-05 — Environments
Separate Appwrite projects and service credentials for local dev, protected staging and production. One production Vercel project plus preview environments mapped to the right Appwrite project; isolated test fixtures. Production owned by client, least-privilege Zocav access. Choose Vercel Pro or commercially appropriate plan and Appwrite region/plan after checking current terms, region, limits and backup availability. Keep production secrets and provisioning keys outside build output. Never copy live CVs to staging.

### ADR-06 — PWA
One installable PWA, not native apps or an unrestricted offline data store. Native Next.js manifest and a minimal service worker first; evaluate Serwist only after proving build compatibility and private-cache isolation. Detailed policy in section 10.

## 3. Code organization and standards

```text
src/
  app/
    (public)/                  # Public routes, layouts, SEO
    (auth)/workspace/login/    # Staff authentication
    (staff)/workspace/         # Protected operational views
    api/v1/                    # Forms, safe downloads, health, integrations
    manifest.ts
    sitemap.ts
    robots.ts
  components/
    ui/                        # HeroUI wrappers only when useful
    marketing/
    workspace/
  domains/
    intake/
    identity/
    organizations/
    talent/
    recruitment/
    jobs/
    verification/
    documents/
    communications/
    governance/
  server/
    appwrite/                  # Session and privileged client factories
    auth/                      # Session and staff identity resolution
    authorization/             # Policy functions
    repositories/              # Typed query and persistence helpers
    security/                  # Abuse, validation, audit
    observability/
  config/
  schemas/
  styles/
public/
  sw.js
  icons/
appwrite/
  schema/
  migrations/
  functions/
scripts/
tests/
  unit/
  integration/
  e2e/
docs/
.github/workflows/
AGENTS.md
README.md
.env.example
```

Domain services control business invariants; repository functions enforce query constraints and don't accept raw untrusted filters. Shared DTOs are separate from persisted rows. Use typed error codes, safe error UI and correlation IDs. Zod server validation, TypeScript strict, formatting and linting. Prefer simple interfaces over speculative abstractions. A migration never silently resets or deletes production data. Commit only intended source and test fixtures, no credentials or PII. Use package audit and dependency review; do not apply all upgrades blindly.

## 4. Route and screen inventory

### Public routes (V1)

| Path | Purpose / screens | Actions |
|---|---|---|
| / | Employer-first hero, services and specialisms, honest trust evidence, process, professional CTA, verified explanation, real openings/insights when available | Hire, join |
| /employers | Services, hiring pain/solutions, engagement models, FAQ | Hiring requirement |
| /professionals | Benefits, confidentiality, profile/verification overview | Registration |
| /specialisms | AEC disciplines index | View role |
| /specialisms/[slug] | Role, skills/software, experience, appropriate cities, two CTAs | Hire, join |
| /how-it-works | Employer/professional workflows | Hire, join |
| /verification | Independent checks, evidence required, limits, privacy and FAQ | Ask about verification |
| /employers/hire | Short employer form | Submit |
| /professionals/join | Short professional form, optional CV/link and job context | Submit |
| /jobs | Filterable live jobs, genuine empty state | View opening |
| /jobs/[slug] | Role, location, type, responsibilities, compensation when shared, expiry | Apply |
| /insights | Approved articles (omit if no published content) | Read |
| /insights/[slug] | Static/approved editorial content | Relevant CTA |
| /about | Approved company/founder/team story | Contact |
| /contact | Contact details, inquiry form | Submit |
| /privacy, /terms | Client-approved documents | Read |
| /thank-you/employer, /thank-you/professional | Reference presented without personal data | Next step |
| /offline | Static offline explanation | Retry |
| not-found, error | Proper status, navigation, retry | Recover |

Navigation maximum six main items as in blueprint. Suggested Employers / Professionals / Specialisms or How It Works / Jobs / About (Insights via secondary nav) / Hire Talent button. Redirect aliases rather than duplicate content. Actual contents and live vacancy visibility depend on approval.

### Staff workspace (V1)
| Path | Core UI |
|---|---|
| /workspace/login | Invite-only staff sign-in, reset/recovery |
| /workspace | New leads, applications, pending checks, shortlist tasks, overdue follow-ups, alerts |
| /workspace/leads | Employer inquiries + contact inbox; filters, owner, status, convert/dismiss |
| /workspace/organizations/[id] | Company, contacts, legitimacy review, related mandates |
| /workspace/requirements | Mandate list; owner, status, role, urgency, location |
| /workspace/requirements/[id] | Requirement details, candidates, consented introductions, history |
| /workspace/professionals | Search/filter/paginate; duplicate-review workflow |
| /workspace/professionals/[id] | Profile, skills, document references, availability, submissions, permission-safe actions |
| /workspace/recruitment | Pipeline per mandate plus accessible table view |
| /workspace/verification | Assigned checks, evidence, reviewer/outcomes, correction queue |
| /workspace/jobs | Draft/published/closed jobs, publishing and expiration |
| /workspace/jobs/[id] | Job details, application queue/triage |
| /workspace/follow-ups | Due, overdue, assigned, completed tasks |
| /workspace/notifications | Failed/pending delivery visibility; authorized retries |
| /workspace/settings | Approved settings and invited staff roles |
| /workspace/audit | Restricted audit events |
| /workspace/content, /workspace/commercial | Later approved slice only |

Candidate portal and employer portal not exposed until V2. Hide unfinished routes; never fake dashboards or live numbers. Every list has loading/empty/error/pagination and keyboard-accessible actions. All protected layout checks are for navigation only; service-level policies are authoritative.

## 5. Database engineering: V1 data dictionary

Use Appwrite system row IDs and timestamps. Names below are logical identifiers; define actual column sizes and migration manifests after SDK smoke test. ID references use immutable strings, enforce existence/ownership in services; do not assume SQL joins or foreign-key cascades. Date/time UTC ISO, display Asia/Kolkata. Use stable slugs for public content. Sensitive contact information is not full-text indexed. Common mutable operational rows: status where relevant, ownerId, createdBy where known, optional archivedAt, revision/version for conflict detection; never allow arbitrary client updates. Use indexes for named queries rather than every field.

Notation: s=bounded string, text=bounded long text, i=integer, b=boolean, dt=datetime, e=validated enum, id=reference. Nullable fields explicitly optional. All required fields non-null unless stated. Unique indexes enforced in Appwrite where supported and tested; deterministic IDs provide additional retry safety.

| Table / slice | Essential columns | Key indexes and invariants |
|---|---|---|
| staff_profiles / A | authUserId:id, displayName:s, active:b, timezone:s | unique authUserId; roles authoritative from teams |
| employer_leads / A | companyName:s, contactName:s, designation:s?, email:s, phone:s, disciplineId:id, roleTitle:s, openings:i, city:s, experienceMinMonths:i?, experienceMaxMonths:i?, urgency:e, JD documentId:id?, status:e, ownerId:id?, organizationId:id?, convertedRequirementId:id?, source:s?, submissionKey:s | unique submissionKey; status+owner+created; company search; openings positive |
| contact_inquiries / A | name:s, email:s, phone:s?, category:e, message:text, status:e, ownerId:id?, submissionKey:s | unique submissionKey; status+created |
| professionals / A/B | fullName:s, email:s, normalizedEmail:s, phone:s?, city:s, disciplineId:id, specialization:s?, experienceMonths:i, availability:e, availableFrom:dt?, preferredCities:s[]?, expectedCTCMinPaise:i?, expectedCTCMaxPaise:i?, workPreference:e?, portfolioUrl:s?, status:e, ownerId:id?, authUserId:id? (future), profileSource:e | discipline+status, owner+status, exact normalized contact lookup; never merge/update merely on unverified email |
| intake_submissions / A | ref:s, submissionKey:s, kind:e, createdProfessionalId:id?, linkedJobId:id?, payloadFingerprint:s, status:e, source:s? | unique submissionKey/ref; immutable receipt; review duplicate matches instead of overwriting |
| disciplines / A | name:s, slug:s, active:b, sortOrder:i | unique slug; seed approved categories (architecture, interiors, civil/structural, site, BIM, QS/estimation, project management, MEP if offered) |
| skills / B | name:s, normalizedName:s, disciplineId:id?, active:b | unique normalizedName or equivalent composite |
| professional_skills / B | professionalId:id, skillId:id, evidenceType:e, evidenceRef:id?, reviewedBy:id? | unique professionalId+skillId; skillId+professionalId; evidence separate from claim |
| organizations / B | legalDisplayName:s, website:s?, city:s?, industry:s?, legitimacyStatus:e, reviewNotes:text?, ownerId:id?, active:b | name/search, status+owner; duplicate review; no unverified public claims |
| employer_contacts / B | organizationId:id, name:s, designation:s?, email:s, phone:s?, primary:b | organizationId; normalized contact matching |
| hiring_requirements / B | organizationId:id, employerLeadId:id?, title:s, disciplineId:id, openings:i, filledCount:i, city:s, mode:e?, employmentType:e?, expMinMonths:i?, expMaxMonths:i?, compensationMinPaise:i?, compensationMaxPaise:i?, requirements:text, urgency:e, ownerId:id, status:e, agreementRef:s?, activatedAt:dt?, closedAt:dt? | organizationId+status; ownerId+status; filledCount between 0 and openings; active requires approved commercial authority |
| candidate_submissions / B | requirementId:id, professionalId:id, stage:e, ownerId:id, screeningSummary:text?, consentRecordId:id?, introducedAt:dt?, rejectionReason:s?, version:i | unique requirementId+professionalId; requirementId+stage; ownerId+stage; stage transitions only |
| recruitment_events / B | submissionId:id, requirementId:id, eventType:e, actorId:id, occurredAt:dt, notes:text?, objectRef:s? | submissionId+occurredAt; append-only within application |
| jobs / A/B | slug:s, requirementId:id?, publicTitle:s, disciplineId:id, employerDisplay:s? (only approved), city:s, mode:e, employmentType:e, expMinMonths:i?, expMaxMonths:i?, publicDescription:text, salaryMinPaise:i?, salaryMaxPaise:i?, publishedAt:dt?, expiresAt:dt?, status:e, ownerId:id | unique slug; status+expiresAt; discipline+status; publish only after employer/role review |
| job_applications / A/B | jobId:id, professionalId:id, intakeSubmissionId:id, status:e, reviewedBy:id?, convertedSubmissionId:id?, appliedAt:dt | unique intakeSubmissionId; jobId+status; dedupe via review of candidate/job, never disclose other applicants |
| verification_checks / B | professionalId:id, type:e, status:e, assignedVerifierId:id, evidenceDocumentId:id?, method:s?, reviewerId:id?, completedAt:dt?, expiresAt:dt?, outcomeReason:s?, version:i | professionalId+type+status; verifierId+status; completed result requires evidence or documented approved method |
| documents / A/B | ownerType:e, ownerId:id, bucketId:s, fileId:s, classification:e, originalName:s, mime:s, sizeBytes:i, sha256:s?, scanStatus:e, uploadedAt:dt, deletedAt:dt? | unique bucketId+fileId; ownerType+ownerId; scanStatus+uploadedAt |
| consent_records / A/B | subjectType:e, subjectId:id, purpose:e, scopeRef:id?, policyVersion:s, grantedAt:dt?, withdrawnAt:dt?, source:e, status:e | subject+purpose+status; append-only grants/revocations; specific sharing consent required |
| profile_shares / B | professionalId:id, organizationId:id, requirementId:id, consentRecordId:id, approvedBy:id, allowedFields:s[], expiresAt:dt?, revokedAt:dt?, method:e, status:e | professionalId+organizationId; requirementId; record external disclosure only, no public link |
| follow_ups / A/B | entityType:e, entityId:id, assignedTo:id, dueAt:dt, summary:s, status:e, completedAt:dt? | assignedTo+status+dueAt |
| notification_outbox / A/B | eventKey:s, channel:e, recipientRef:s, templateKey:s, payloadRef:s, status:e, attempts:i, nextAttemptAt:dt, providerMessageId:s?, leaseUntil:dt?, lastErrorCode:s? | unique eventKey; status+nextAttemptAt; no raw CV or secret in payload |
| audit_logs / A/B | actorType:e, actorId:id?, action:s, resourceType:e, resourceId:id, outcome:e, correlationId:s, occurredAt:dt, safeMetadata:text? | resourceId+occurredAt; actor+occurredAt; append-only, separate restricted read |
| site_settings / A | key:s, value:text, updatedBy:id | unique key; only approved settings |
| rate_limit_buckets / A | keyHash:s, windowEnd:dt, hits:i | unique keyHash+window; atomic update/expiry |
| notification_subscriptions / B | staffUserId:id, deviceKey:s, provider:e, subscriptionRef:s, active:b, updatedAt:dt | unique deviceKey/provider; staffUserId+active; private tokens |

Avoid using unverified form email as an account identity. New submissions with matching email/phone go to a review queue or link only after trusted verification; never use an anonymous submission to mutate an existing profile. Implement intake/identity/consent in the same database transaction with durable outbox as applicable. Storage writes and provider calls are external: use compensating cleanup and explicit states rather than pretending they are transactional. Test Appwrite transactions and conflict behavior; if unavailable under the selected version/plan, design a documented compensating workflow before launch. Draft storage prefix/file IDs and deduplication must be server assigned.

### Buckets and data access

- public-assets: approved site media only, public read, server-controlled write.
- private-intake: CVs and JDs, no public read or anonymous create. Max 3 MB PDF, one optional file per V1 submission. Validate multipart body size, signature, MIME, parser constraints, malware status; quarantine in private storage until clean.
- restricted-verification: only necessary evidence, verifier assignment and restricted reviewer access. Do not collect Aadhaar, PAN or other unnecessary sensitive identity records.
- Portfolio links accepted as HTTPS references. Do not auto-fetch arbitrary URL content (SSRF and privacy risk). Hosted project images/larger portfolios are V2.
- Downloads use authenticated authorization, clean scan state, correct classification, short/no-cache responses and attachment disposition; do not expose unauthenticated file URLs. Test response limits. No client-supplied bucket or permission target. Never make scan-failed files visible; if reliable scanner cannot be commissioned, launch with file uploads disabled and link/manual safe collection instead.
- No broad table or bucket client permissions on sensitive records. Appwrite table and row grants are additive; row security does not undo broad table grants. Enable file/row security and test direct SDK access. Default V1 database reads/writes server-only; static public content uses sanitized server projection.
- Retention policy, deletion and backup retention must be approved before real data ingestion. Implement withdrawal/correction request tickets, legitimate hold exceptions, file deletion, record anonymization as appropriate and documented backups purging. Do not promise removal from all backups instantly.

## 6. State machines and workflows

| Entity | Allowed core states / transitions |
|---|---|
| Lead | new → contacted → qualified → converted; new/contacted/qualified → closed/spam; reopen only authorized with reason |
| Requirement | draft → approved → active; active ↔ on_hold; active → filled/cancelled/closed; approved → cancelled; reopen authorized only with capacity and agreement |
| Professional record | new → reviewed → active; active ↔ inactive; archived/withdrawn are restricted terminal states except authorized restoration; availability independent |
| Candidate submission | sourced → screened → shortlisted → introduced → interviewing → offer → hired; explicit reject/withdraw paths; backtracking/reopen requires reason, event and role |
| Application | received → reviewed → progressing/rejected/withdrawn; optional convert to mandate submission; separate from professional profile |
| Verification check | pending → reviewing → verified/failed/inconclusive; verified → expired/revoked; retry creates new documented review rather than overwriting prior evidence |
| Job | draft → published → closed/expired; republish must re-review and be non-expired; public view omits nonpublished/noncurrent |
| Follow-up | open → completed/cancelled; overdue derived from dueAt; reassign/complete logged |
| Document | uploaded/quarantined → clean/rejected; scan errors remain quarantined; delete by authorized retention workflow |
| Outbox | pending → leased → sent; retry_wait → leased; permanently_failed after policy limit; reconcile ambiguous provider results |

Business workflow details:
1. Employer submits form; server validates, checks abuse and idempotency; staged attachment quarantined if provided; transaction creates lead/consent/receipt/outbox; user sees success only after commit. Staff gets alert, owner assigned. Assess legitimacy and qualification; convert to organization/contact/requirement, keeping original lead link. Activate only after approved terms recorded; track capacity and deadline.
2. Professional joins/ applies; capture consent and receipt; create separate intake record; review suspected duplicates; enrich profile later. Never reveal whether another person already registered. Candidate can be in multiple mandates. Recruiter searches scoped talent and records evidence-backed screening, notes and next action.
3. Public job application uses a published, unexpired job checked at write time. Staff triages job application; optionally links to a private mandate after consent. Jobs and mandates distinct; multiple public listings may be associated with the same mandate only if operating rules allow.
4. Shortlist/introduction: check organization legitimacy, mandate status, recruiter ownership, candidate availability and specific, current consent. Record exact shared fields, recipient company and purpose. Use secure approved staff process, not untracked CV email blasts; external copies cannot be technically revoked after export, so restrict data and define handling agreements. No self-service links in V1.
5. Verification: check policy and candidate consent, assign verifier, review minimal evidence, log individual check outcomes, provide correction/escalation. Skills are self-reported or documented assessment; no arbitrary percentages. Overall badge only derives from approved current required checks. Otherwise show precise completed checks without blanket assurance.
6. Interview/offer/joining events: schedule/record date, attendees, feedback and result, distinguish hired vs confirmed joined. Placement count increments only once under concurrency. Require explicit reason on lost mandate and rejection. Notify only intended recipients; email/WhatsApp templates limited to approved content.
7. Finance later: approved quote → versioned agreement → joining verification → invoice reference → receipts → outstanding amount → replacement claim. Currency INR; integer paise; commissions basis points/rational; deterministic rounding; tax separated. Statutory accounting remains external until integration approved.

## 7. Identity, RBAC, ABAC and privacy

**V1 identity:** staff invitation only; Appwrite Auth via SSR session cookies; enable secure staff MFA if supported and approved; no open staff sign-up; session expiry/revocation, password recovery and account disable. Resolve session with fresh per-request SDK client and authoritative staff team membership. Do not trust role claims, query params, client labels or candidate email. Secure HttpOnly cookies, Secure in production, appropriate SameSite/path, CSRF/origin protection on mutations and validated return URLs.

Roles: Owner (bootstrap and staff access), recruitment manager (team workload/mandate approval), recruiter (assigned records), verifier (assigned checks), content publisher (approved jobs and public content), finance (later). Small team can hold several explicit roles; no automatic master bypass. Public guests can read public pages and submit permitted forms only. Candidate and employer roles deferred.

| Action | Owner | Manager | Recruiter | Verifier | Publisher | Guest |
|---|---|---|---|---|---|---|
| Staff invite/revoke/role grants | Yes | No | No | No | No | No |
| Lead triage/assign | Scoped | Team | Assigned/self | No | No | Submit only |
| Mandate activate/close | Scoped | Team | Request/assigned transitions | No | No | No |
| Private candidate search/profile | Scoped | Team | Assigned/approved sourcing scope | Assigned check fields only | No | Submit own form only |
| Clean CV download | Explicit scope | Team needing data | Assigned/approved purpose | Necessary only | No | No |
| Raw verification evidence | Only assigned verifier or audited exception | No by default | No | Assigned only | No | No |
| Verify outcome | Only explicit verifier role | No | No | Assigned | No | No |
| Share candidate outside Guild | Explicit approval/consent | Team + consent | Assigned + consent | No | No | No |
| Publish job/content | Explicit publisher | If granted | Draft if granted | No | Yes | Read published |
| View audit | Restricted | Relevant team | Own operational events | Own check history | Own events | No |
| Delete/export PII | Restricted, audited approval | Request only | No | No | No | Privacy request |

"Scoped" is not unconstrained access. Every operation uses a centralized authorize(actor, action, resource, context) function with default deny. Example checks: active staff, permissions, assigned owner/team, employer legit status, mandate current state, consent expiry/revocation, data class and necessary purpose, scope of share. Enforce on list queries as well as direct ID fetches and exports. Resolve policy facts from trusted database, not client. Direct database access test with ordinary session and no API key must fail to read private data. Create separate API keys for runtime, provisioning and notification/cleanup where feasible; audit, rotate, never log. Provisioning key never lives in Vercel runtime.

## 8. HTTP contracts, errors and integration boundary

| Method / endpoint | Who | Input / result |
|---|---|---|
| POST /api/v1/intake/employer | Guest | bounded form + optional PDF + consent version + idempotency key; 201/200 receipt |
| POST /api/v1/intake/professional | Guest | bounded form + optional PDF/link + consent + optional job ID; 201/200 receipt |
| POST /api/v1/intake/contact | Guest | name/email/category/message + anti-abuse; 201 receipt |
| GET /api/v1/documents/[id] | Authorized staff | clean private authorized attachment, no-store |
| GET /api/v1/public/jobs | Public | approved bounded filters, sanitized paginated projection |
| Staff mutations | Staff | Server Actions or explicit route handlers; typed schema and action policy per edit/transition |
| GET /api/health | Infrastructure | minimal status; no environment contents, secrets or detailed dependencies |

API response convention: success { ok:true, referenceId?, data? }; failure { ok:false, code, message, requestId }; validation errors with allowlisted field issues. 400 validation, 401 unauthenticated, 403 denied (404 for concealed resources), 409 conflict, 413 oversized body, 429 rate-limited, 503 temporary failure. Safe client copy; never return stack traces, raw provider responses or existing PII. Use bounded payloads, content type checks, and retries with same idempotency key. If key reused with changed payload reject conflict without exposing old fields. Use CSRF safeguards on staff actions; Turnstile verify server side on guest intake and apply scoped rate limits across server instances. Do not use an in-memory map for distributed rate limiting. Prefer durable Appwrite atomic counters or vetted external rate limiter if atomicity not verified.

### Messaging and failure recovery
Appwrite Messaging providers must be configured and authenticated. Its email API references user, target or topic IDs; a raw guest email is not an established recipient type in the reviewed API. Do not create phantom auth accounts to deliver form confirmations. P0 spike: test approved guest delivery via a configured provider's transactional API in a server-only adapter if Messaging cannot target guests directly. Retain Appwrite Messaging for staff and registered users; any direct provider exception requires approval/configuration. No WhatsApp automation unless official provider separately approved; click-to-chat link suffices initially.

Persist outbox entry with business write. Worker claims due events atomically with lease, uses deterministic provider/idempotency keys when supported, retries transient errors with capped exponential backoff and jitter, reconciles unknown results before resending, marks permanent errors visible for authorized retry. No promise of exactly-once email delivery if provider cannot guarantee it. Submission success must not depend on confirmation delivery. Unsubscribe marketing separately; generic alerts on lock screens. Jobs run as Appwrite Functions with least privileges and bounded batch sizes. Never use a preview project for sending real messages.

## 9. Frontend, design system and SEO

Brand direction is provisional: architectural editorial typography, neutral canvas, one distinctive brand accent, real approved AEC photographs, modest corner radii; not a generic rounded SaaS template. Cue Design is an unresolved reference, not an installed library. Confirm its URL and use as inspiration only, no proprietary interface clone. Define tokens for contrast, type scale, spacing, grids, borders, states and dark/light as required. HeroUI interactive controls and accessible tables; semantic HTML and custom responsive marketing layouts. Public and workspace visual density differ but share tokens.

Core components: header/mobile nav, hero/CTAs, specialism index, proof blocks (conditional), job card/filter/detail, registration and hiring forms, consent notice, success receipt, empty/error/loading, staff sidebar, action toolbar, data table and filters, stage timeline, verification checks/evidence panel, permission-aware actions, modal/dialog, notifications and toasts. Do not rely on color or drag-and-drop only. Include skip links, landmarks, keyboard focus, accessible labels and form error association. Target WCAG 2.2 AA; test keyboard, contrast, zoom and reduced motion.

SEO: static/cached public routes, unique metadata/canonical, Open Graph cards, sitemap excludes staff/private/drafts; robots noindex private routes but auth is actual security. JSON-LD Organization and JobPosting only accurate, live, eligible information; remove expired jobs/linking, no invented salary or city pages. Approved real content and trustworthy local specialization. GA4/Search Console as approved; no CV/contact data, query-string PII, heatmaps/session recordings on forms or staff pages. Measure events with anonymous/nonidentifying IDs only. Performance target p75 real-user LCP <=2.5s, INP <=200ms, CLS <=0.1; use test baselines before traffic exists. Do not claim Lighthouse score until measured.

## 10. PWA engineering specification

- One HTTPS same-origin installable app. app/manifest.ts includes stable id, name/short_name, start_url '/', scope '/', display standalone, theme/background colors, approved 192/512 icons and maskable icon; shortcut to jobs or hire when supported. Staff entry navigates to authenticated workspace. Provide browser-specific install guidance only when relevant.
- Minimal service worker in production (disable in development). Versioned static shell assets and /offline fallback only; immutable build asset caching bounded by version and size. Default navigations/network requests network-only, fallback for offline GET navigation. Optional explicitly allowlisted anonymous public assets/pages only after cache QA; never broadly cache all GET/RSC requests. Bypass RSC flight/router prefetch, auth cookies/headers, workspace/auth/API/private media, all writes and confidential files. Respect no-store. Do not cache 401/403 or private responses. No offline mutations, local CVs, financial data or PII drafts. Service worker origin scope can intercept private requests; bypass logic and negative tests necessary.
- Check safe SW lifecycle across deploys: serve worker with no-cache update policy, version caches, activate cleanup, update toast/reload when safe (no unsaved form loss), logout clears any account-specific local storage and unsubscribes staff push or disables server binding. No service worker behavior should weaken sessions or security headers.
- Push opt-in for staff only after user gesture. Appwrite Push/FCM integration requires verified SDK/browser compatibility and identity binding under SSR; if unsuitable choose narrowly scoped Web Push + VAPID server adapter with approval, not a second service worker that conflicts with the PWA. Store private per-device subscription IDs/payload refs, revoke on logout/offboarding and stale endpoints. Server checks recipients at send time. Notifications say generic "New recruitment task" and link to authenticated route; no contact details on lock screen.
- PWA launch gate: install on Android Chrome and desktop Chrome/Edge; test iOS Add to Home Screen and push capability on supported physical device if available. Verify offline fallback, update/rollback, no private responses in Cache Storage, account switching, logout, notification opt-in/denial/revocation. If device unavailable disclose untested. No native app or guaranteed browser parity.

## 11. Deployment and infrastructure

Vercel is confirmed. Use client-approved account/team, GitHub repo, branch protections, preview per PR, staging branch and main production. Define deployment region near chosen Appwrite region, measure latency before selecting; do not invent or hard-code region/domain. Preview environment protections and sandbox-only credentials. Node runtime; explicitly validate file transfer on actual Vercel deployment. Official docs state default request body 4.5 MB and newer opt-in higher limit public beta; do not depend on beta. Keep one max 3 MB PDF plus overhead; multipart Route Handler; handle 413 gracefully. Do not attempt unrestricted anonymous direct Appwrite uploads. Large files later via vetted scoped upload architecture rather than bypassing permission/rate limits.

Env inventory (names illustrative; no values):
```dotenv
APP_BASE_URL=
APPWRITE_ENDPOINT=
APPWRITE_PROJECT_ID=
APPWRITE_DATABASE_ID=
APPWRITE_RUNTIME_API_KEY=
APPWRITE_PRIVATE_INTAKE_BUCKET_ID=
APPWRITE_VERIFICATION_BUCKET_ID=
APPWRITE_PUBLIC_ASSETS_BUCKET_ID=
APPWRITE_STAFF_TEAM_ID=
APPWRITE_MESSAGING_PROVIDER_ID=
TURNSTILE_SITE_KEY=
TURNSTILE_SECRET_KEY=
# only if approved for guest confirmation:
GUEST_EMAIL_PROVIDER_API_KEY=
GUEST_EMAIL_FROM=
# only if approved for native web push:
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
```
Separate provisioning credentials used only by migration workflow. Public client env only IDs/site keys specifically safe to expose. Startup schema validation; missing required integration fails explicitly, optional feature remains disabled. Email domain authentication, test deliveries, sender limits and alerts. Vercel build uses pinned Node/pnpm, install frozen lockfile, lint, typecheck, tests, production build. Appwrite migrations dry-run and compare schema; additive migration before dependent app release; destructive migrations separately backed up and approved. Rollback code to known good deployment and verify schema backward compatibility. Test restore in isolated project, document RPO/RTO with client; no promise until plan/service limits confirmed.

## 12. Test and release matrix

| ID | Test | Expected |
|---|---|---|
| T01 | Employer form valid + retry same key | One lead, receipt, consent and notification record |
| T02 | Candidate form without CV / optional safe upload | Saved intake; no mandatory document; private quarantine |
| T03 | Existing contact submitted anonymously | No profile overwrite, account enumeration or unsafe merge |
| T04 | Invalid form, wrong MIME, oversize, malware sample via approved test fixture | Rejected or quarantined, no public document; clean handling |
| T05 | Database or storage fail mid-submit | No false success; cleanup/retry remains observable |
| T06 | Email provider unavailable | Lead remains saved, outbox retry visible |
| T07 | Unauthenticated and wrong-role user attempts every staff mutation | Denied server-side; no data written |
| T08 | Cross-scope direct ID/list/search/file access and ordinary SDK access | No unauthorized rows, raw evidence or documents |
| T09 | Revoked staff session and consent withdrawal | Access blocked; external introduction denied |
| T10 | Concurrent lead conversion/duplicate submissions and stage updates | Idempotent, conflict detected, audit intact |
| T11 | Candidate linked to two mandates | Independent stages; no global placement overwrite |
| T12 | Job publish/expire/close, apply race | Current public projection only, invalid apply rejected |
| T13 | Verification update without evidence/wrong verifier, expiry | Denied or correctly incomplete; no arbitrary badge |
| T14 | Lock-screen push and logout/account switch | Generic alerts; device revoked; no private cache |
| T15 | Offline and SW update including workspace RSC fetches | Public fallback, no cached PII, no offline writes |
| T16 | Mobile, keyboard, contrast, focus, error states | Usable and accessible, no clipping |
| T17 | SEO/canonical/sitemap/structured data | Only valid approved public pages |
| T18 | Load/abuse/rate limit on preview | Shared limiter works, no secret leak, capped resources |
| T19 | Migration replay/preview prod isolation/rollback restore | Idempotent, no prod data loss |
| T20 | End-to-end UAT with synthetic employer, candidate and staff | Requirement → shortlist → interview → outcome; documentation and permissions correct |

Tests: Vitest pure policies/state machines/schemas/cost calculations; integration using isolated Appwrite project and controlled sandbox email; Playwright public + staff flows in staging (multiple roles and session changes). Security review on authorized own environments only. Manual device PWA QA. Add release gates: no unresolved critical/high security issues; no false success or PII leakage; build and tests pass; real approved content, consent/privacy and retention; provider, error alerting and SLA owner configured; backup restore and rollback rehearsed; signed UAT. Tests not executed yet; all criteria pending implementation.

## 13. Implementation backlog and milestones

| Order | Work package | Depends on | Acceptance |
|---|---|---|---|
| 0 | Freeze P0 scope, actual services, policies, taxonomy, brand, domain and approval owners | Stakeholder | Decision log, acceptance criteria signed |
| 1 | Repo, pinned dependencies, HeroUI spike, CI, env validation | 0 technical choices | Clean build, preview using dev/staging only |
| 2 | Appwrite projects, migrations, staff role setup, scanner/messaging/transaction spikes | 1 | Typed schema, least privilege tests, reliable paths |
| 3 | Auth, policies, consent, audit and outbox service | 2 | Deny-by-default, integration tests |
| 4 | Design system and marketing routes | 0,1 | Responsive approved layouts, SEO checks |
| 5 | Public forms, attachments, confirmations, inbox + job listings | 2,3,4 | Intake A end-to-end and abuse tests |
| 6 | PWA manifest, offline shell, updates | 1,4,5 | Install/offline and negative cache tests |
| 7 | Organization/mandate conversion, talent data and search | 3,5 | Duplicate review, ownership, scoped filters |
| 8 | ATS, applications, events, introductions, follow-ups | 7 | Valid state transitions, per-mandate stage, audit |
| 9 | Manual verification evidence and staff notification/push | 2,3,7 | Reviewed checks, consent; provider/device tests |
| 10 | Full regression, performance, accessibility, backup, security and UAT | 5–9 | Release gates T01–T20 |
| 11 | Vercel production release and handover | 10 | Verified domain, alerting, runbook, owner training |
| 12 | CMS, commercial integration and self-service discovery | validated operations | Separately approved scope |

Indicative six-week planning target for a tightly scoped V1 with available development capacity, content and decisions: W1 discovery/foundation; W2 public site and intake; W3 inbox plus job board/PWA; W4 recruitment workflows; W5 verification/integration QA; W6 UAT/production. Re-estimate at end of W1 and after Release A. Do not label six weeks a committed deadline or guaranteed single-developer effort. Critical path: policies/brand → infrastructure spikes → secure data access → intake → workspace/verification → UAT. Testing in each work package, not postponed.

Business validation of later features: review employer interviews, paid mandates, actual recruitment costs and repeatability over 90 days. Proposed Pune/Mumbai pilot only if stakeholder accepts. After liquidity and demand, V2 accounts/organization memberships/portfolio privacy and billing entitlements. Then paid ads, contracts and analytics; no premature CPC, AI scoring, subscriptions, contract payroll or native mobile app.

## 14. Agent implementation rules and review checklist

1. Read original blueprint, competitive report, this plan, repo instructions and current code. Maintain decision log and requirement-to-test matrix.
2. Before coding each package, inspect affected modules, data migration, authorization, failure cases and acceptance tests. Confirm material unresolved choices; otherwise document small assumptions.
3. Work on small reviewable changes. No silent scope expansion, speculative infra, duplicate UI systems, permissive database setup, fake data, hard-coded credentials, real PII test fixtures, or bypass to pass tests.
4. Integrate actual Appwrite via isolated staging credentials; use mocks only in tests. Never represent a stub as operational. If credentials unavailable, implement adapter/contracts and state test limits.
5. For each change: lint/typecheck, unit/integration/e2e relevant tests, build, report actual execution/results. Inspect UI in browser at desktop/mobile sizes. Update schema, workflows and docs whenever changed; preserve backward compatibility.
6. Review before merge. Independent security review for auth, permissions, guest forms, documents, outbox and PWA service worker. Release with P0 blockers resolved, explicit known limits and rollback plan.
7. Deliver README, environment and provisioning guide, manifest/schema, permissions and data dictionary, routes/API contracts, test results, staff runbook, deployment/rollback/recovery guide, decision log and release notes. Keep documents current; split this master plan into repo docs as implementation progresses.

Definition of done: functionality works with real configured staging backend; permitted state transitions, server authorization and failure behavior tested; responsive/accessible UI; no sensitive logs/cache; migration/recovery documented; build/tests run and evidence recorded; client UAT where relevant.

## 15. Decisions to confirm and self-critique

| Open item | Recommended default / consequence |
|---|---|
| Actual Cue Design URL, brand/logo/font, real photos | Provisional neutral editorial design; no final visual fidelity until approved |
| Client legal identity, domain, owner/team contact | Needed for prod domain, emails, legal content and ownership |
| Recruitment services and commercial terms | Permanent and sourcing pilot; advertise only services actually provided |
| Verification methodology, reviewer competence, evidence and privacy | Independent manual checks; no badge until procedure exists |
| Candidate consent and retention / deletion | Data minimization and private by default; approval before production intake |
| CV optional vs original mandatory | Optional proposed to reduce friction; approve |
| Staff roles and capacity, follow-up SLA | Small explicit team roles; public SLA only if staffed |
| Live jobs and proof content | Hide if none; no fake listings or testimonials |
| Appwrite plan, region, provider, scanning and transactional guest delivery | Spike and validate; direct guest mail adapter exception or revise confirmation workflow |
| PWA push | Installation/offline shell in V1; push only if tested provider + identity binding |
| Budget, release date, client acceptance owner | Original timeline obsolete if build starts now; estimate from slice capacity |

Earlier plans overbuilt 20+ tables and portals upfront, assumed automatic guest email delivery, conflated candidate status with individual job stages, underestimated upload/cache risks, and included finance before validating business delivery. Corrections: deploy in slices; separate intake, mandate, application and submission; no arbitrary verification score; no public candidate search; explicit PWA private-cache denial; phased commerce; validate provider behavior and limits. File upload max 3 MB is an engineering assumption within default Vercel request size, not a provider guarantee; actual multipart and download tests required. No infrastructure has been provisioned and no software has been tested by creating this plan.

## 16. Sources and verification notes

Project sources (reviewed in full):
- AEC_Guild_Website_Blueprint.docx — primary business hypothesis, form fields, content, site map, conversion and 90-day targets.
- AEC_Guild_Competitive_Intelligence_Report.docx — competitor-reported models, provisional pricing, recruitment workflows, consent and risk recommendations.
- Subsequent discussion — hybrid model, India, internal workspace, V1 jobs, Appwrite Messaging, manual verification, Vercel and PWA.

Official technical references consulted 27 December 2026:
- Next.js PWA guide: https://nextjs.org/docs/app/guides/progressive-web-apps
- Appwrite SSR auth: https://appwrite.io/docs/products/auth/server-side-rendering
- Appwrite row/table permissions: https://appwrite.io/docs/products/databases/tablesdb/permissions
- Appwrite transactions: https://appwrite.io/docs/products/databases/tablesdb/transactions
- Appwrite Messaging providers: https://appwrite.io/docs/products/messaging/providers
- Appwrite Messaging targets: https://appwrite.io/docs/products/messaging/targets
- Appwrite Node server Messaging API: https://appwrite.io/docs/references/cloud/server-nodejs/messaging
- Vercel Functions limits: https://vercel.com/docs/functions/limitations
- Vercel account plans: https://vercel.com/docs/plans
- HeroUI: https://heroui.com/ (resolve stable install guide/peer dependencies at initialization)

Competitor facts, finance assumptions and private authorization architecture are not independently audited by this technical specification. Current exact package versions, regional availability, costs, Appwrite quotas and physical-device behavior must be checked in Phase 0/1. No competitor protected interface is to be copied.

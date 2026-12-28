# AEC Guild development instructions

Read docs/MASTER_PLAN.md before any changes and docs/STATUS.md for current implementation.
Preserve Next.js App Router, HeroUI v3, Appwrite, Vercel, and PWA.
Do not enable anonymous form ingestion until Appwrite schema, real staging integration,
approved consent, durable rate limits, notification outbox, and privacy tests are ready.
No dummy statistics, false submission success, fake jobs, or fake verification claims.
Use server-only privileged clients; authorize every sensitive operation using trusted
session/membership/resource facts; no broad table/bucket grants. Never commit secrets
or personal data, create ghost Auth accounts for guests, cache private data, or deploy
unapproved production changes. Add tests for each state and policy change.
Run lint/typecheck/test/build; record actual results. PWA cache stays offline-shell only.
Use incremental schema migrations. No destructive production changes.

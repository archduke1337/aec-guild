# Implementation status — Phase 0

## Implemented in source
- Pinned Next.js App Router + HeroUI v3 + Tailwind + TypeScript foundation.
- Public employer-first page and role-specific routes; no invented employer logo, job, or statistics.
- Intake preview routes that do not accept candidate or employer personal data; staff workspace entry is gated.
- Minimal PWA manifest, provisional app icons, service worker caching only static offline HTML; private navigation bypass.
- Server-only Appwrite runtime/session client factories, safe environment parsing.
- Initial strict intake schemas, deny-by-default policy functions and recruitment state transitions.
- Unit and browser test definitions, GitHub Actions CI.

## Not implemented or verified
No real Appwrite project credentials, tables, permissions, document scanner, staff Auth,
public form submission, mail provider, ATS, verification operations or external deployment.
No live data. Brand and icon are provisional. Real public launch requires approved
branding, privacy, consent, retention and verified services/job listings. Do not index or publish.

## Foundation verification (28 December 2026)
- ESLint, strict TypeScript and production build: passed.
- Vitest: 9/9 passed.
- Playwright: 6/6 passed across desktop and mobile Chromium emulation using a temporary local Chromium binary; includes offline navigation and cache scope.
- Physical mobile installation, Safari/iOS behavior, push notifications, live backend and production deployment remain unverified.
- Package versions are pinned; ESLint 9 is used for compatibility with the Next.js lint dependency chain.

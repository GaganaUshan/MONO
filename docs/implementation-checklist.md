# Development checklist

## Phase 1 — foundation

- [x] Next.js App Router and TypeScript foundation
- [x] Responsive monochrome interface (Dark, Light, System themes)
- [x] Firebase Authentication session pattern
- [x] Register, sign in, verification redirect, password reset
- [x] Profile and Personal/Work initialization batch
- [x] Tasks and spaces with Firestore validation rules
- [x] Owner-only Firestore Security Rules for all Phase 1 user data
- [x] PWA manifest foundation
- [ ] Publish Firestore rules and verify with two Firebase test accounts

## Phase 2 & 3 — core productivity, insights, reports & calendar sync

- [x] Task details, editing, subtasks, recurrence, deadlines, filters, search, and calendar (Month/Week/Day/Agenda)
- [x] Overdue detection, incomplete task check-in popup, snooze, and rescheduling
- [x] Space management with explicit move-or-delete confirmation
- [x] Insights analytics (7-day trends, productive days, space & priority breakdowns)
- [x] Monthly PDF report export, print stylesheet, Markdown & CSV exports
- [x] Versioned JSON backup with SHA-256 checksum & duplicate-safe restoration
- [x] Google Calendar OAuth 2.0 & two-way incremental sync API routes + Settings UI (awaiting Google & Firebase Admin env keys to test live)

## Remaining phases

- [ ] Configure `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `FIREBASE_ADMIN_*`, and `OAUTH_ENCRYPTION_KEY` in `.env.local` and verify live Google Calendar OAuth
- [ ] Gmail integration and email-to-task
- [ ] Google Drive automated backup uploads
- [ ] Offline IndexedDB mutation queue & service worker
- [ ] Security, isolation, integration, and end-to-end test suites

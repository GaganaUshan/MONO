# MONO — Your Life. One System.

> **Less switching. Less forgetting. More doing.**

**MONO** is a minimalist, futuristic, multi-user personal productivity and life-management SaaS built with **Next.js (App Router)**, **TypeScript**, **Firebase Authentication & Cloud Firestore**, **Google Calendar API**, **Firebase Cloud Messaging (Web Push)**, and **Cloudinary**.

**Live App:** https://mono-life-management-theta.vercel.app

---

## Key Features

### Core Productivity & Task Management
- **Overview Dashboard:** Personalized greeting, daily progress metrics, bounded scrollable task list, High Priority Focus, and session Overdue check-in popup.
- **Unified Tasks Hub:** Switch cleanly between **Upcoming** (Today, Tomorrow, Next 7 days, Later), **By Priority** (Critical → Low), **Overdue**, **Ongoing**, **Completed**, and **All** — with built-in search, date picker, Space, and Priority filters.
- **Spaces:** Organize responsibilities into **Personal**, **Work**, or unlimited custom Spaces, each with optional per-Space Google Calendar linking and safe Move-or-Delete task handling.
- **Full Task Details:** Subtasks, recurring schedules (`daily`, `weekly`, `monthly`, `yearly`), independent scheduled date/time vs. hard deadline, configurable reminder lead times, snooze, duplicate, and starring.

### Time-Blocked Calendar & Multi-Account Google Calendar Sync
- **Responsive Calendar Workspace:** Left rail with mini-month calendar, selected-date inline Quick Add (with synced calendar indicator), and Spaces/Calendars visibility checklist, paired with an hourly **Daily / Weekly** time-grid, **Monthly**, and **Agenda** views.
- **Drag-and-Drop Rescheduling:** Drag MONO task blocks across hours, days, or into the All-Day strip.
- **Multi-Account Per-Space Google OAuth 2.0:** Every user independently connects one or more Google accounts (e.g., Personal + Work) with AES-256-GCM encrypted server-side tokens.
- **Read-Safe Work Calendar Protection:** External Google meetings stay untouched (no unwanted invite/update/cancellation emails), recurring meetings import cleanly as single master records (supporting `BYDAY`, `UNTIL`, and single-day overrides), and Google Meet links surface directly as clickable **Join Meet** buttons.
- **7:00 AM Automatic Morning Sync:** Per-user timezone-aware scheduled sync via Vercel Schedules and GitHub Actions.

### Notes & Poetry Writing Studio + Share Cards
- **Distraction-Free Studio:** Write notes, poems, journals, quotes, or ideas with **Editorial Serif**, **Clean Sans**, or **Typewriter Mono** typography, focus mode, pinning, live word/line counts, auto-save, and 1-click **Convert to Task**.
- **Spotify-Style Share Card Studio:** Turn any note, poem, or highlighted stanza into a crisp 1080p PNG card across 6 curated themes (*Theme Color*, *Obsidian*, *Warm Paper*, *Midnight Velvet*, *Forest*, *Rosewood*) and 3 formats (*Square 1:1*, *Story 9:16*, *Wide 16:9*) with optional circular profile avatar & pen name signature, native mobile Share Sheet support, and PNG download.

### Insights, Monthly PDF Reports & Backups
- **Actionable Insights:** Completion rates, 7-day scheduled vs. completed trends, Space balance, and priority distribution.
- **Monthly PDF Reports & Versioned JSON Backups:** Generate editorial-style multi-page PDF reports, Markdown/CSV exports, and SHA-256 checksum-verified JSON backups with duplicate-safe restore.

### Personalization, PWA & Push Reminders
- **Minimalist Theme Engine:** Dark, Light, and System themes with a custom **Accent Color** picker (presets, color wheel, and hex input) with automatic contrast calculation.
- **Profile Management:** Server-side signed **Cloudinary** avatar uploads (auto face-cropped & optimized), Pen Name, Tagline, Timezone, in-app Change Password modal, and a 3-step First-Time Welcome Onboarding wizard.
- **Installable Mobile PWA + Web Push:** Home Screen install guidance for Android & iOS, plus scheduled per-task push reminders and Daily Morning Digest via FCM HTTP v1.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 15 (App Router), React, TypeScript |
| Styling | Custom CSS Design System with CSS Variables |
| Auth & Database | Firebase Authentication, Cloud Firestore (strict per-user isolation) |
| External APIs | Google Calendar API (OAuth 2.0), Firebase Cloud Messaging (HTTP v1), Cloudinary |
| Validation & Security | Zod, AES-256-GCM token encryption, HMAC-SHA256 OAuth state, RS256 ID token verification |
| Hosting & Automation | Vercel, Vercel Schedules, GitHub Actions |

---

## Multi-User Security Architecture

- All registered users share one deployment and database while maintaining **strict per-user data isolation** (`users/{uid}/...`).
- Firestore security rules enforce `request.auth.uid == userId` on all client-accessible collections (`spaces`, `tasks`, `notes`).
- All sensitive operations (Google OAuth token exchange/refresh, Calendar sync, FCM push dispatch, Cloudinary signed uploads) run exclusively in server-side Route Handlers after verifying the user's Firebase ID token (`RS256`).
- OAuth refresh tokens are encrypted at rest with **AES-256-GCM** and never exposed to the browser.

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and fill in your credentials:
   - **Firebase Web App:** `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`, `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`, `NEXT_PUBLIC_FIREBASE_VAPID_KEY`
   - **Firebase Admin (Service Account):** `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`
   - **Google OAuth 2.0:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OAUTH_ENCRYPTION_KEY`
   - **Cloudinary:** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
   - **Scheduled Jobs:** `CRON_SECRET`

3. **Publish Firestore rules:**
   Deploy [firestore.rules](firestore.rules) in Firebase Console → **Firestore Database → Rules**.

4. **Run locally:**
   ```bash
   npm run dev
   ```

5. **Type check & build:**
   ```bash
   npm run typecheck
   npm run build
   ```

---

## Documentation

- [Architecture Overview](docs/architecture.md)
- [Google Cloud OAuth Setup](docs/google-cloud-setup.md)
- [Implementation Checklist](docs/implementation-checklist.md)

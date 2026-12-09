# MONO — Your Life. One System.

Phase 1 foundation for a secure multi-user productivity SaaS, using Firebase Authentication and Cloud Firestore.

## Start locally

1. Create a Firebase project, enable Email/Password in Authentication, create a Firestore database, and register a Web app.
2. Copy `.env.example` to `.env.local` and paste the Web app configuration Firebase gives you.
3. Copy `firestore.rules` into **Firestore Database → Rules** in the Firebase console and publish it before testing the app.
4. Install dependencies with `npm install`, then run `npm run dev`.

See [docs/architecture.md](docs/architecture.md), [docs/google-cloud-setup.md](docs/google-cloud-setup.md), and [docs/implementation-checklist.md](docs/implementation-checklist.md).

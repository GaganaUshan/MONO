# MONO system architecture

```text
Browser / PWA
  └─ Next.js App Router (React client components where Firebase is needed)
       ├─ Firebase Authentication (user session)
       ├─ Cloud Firestore (owner-scoped documents + security rules)
       ├─ Firebase Storage (future owner-scoped attachments)
       └─ Server-only integration services
            ├─ Google OAuth credential vault
            ├─ Calendar sync workers
            ├─ Gmail proxy / email-to-task
            └─ Drive reports and backups
```

The product is a modular monolith: feature UI lives under `src/app` and `src/features`; sensitive integrations and background jobs live in server-only modules. Every user has a top-level `users/{uid}` document; all private resources are nested under it. Firestore Security Rules are the final enforcement boundary and compare each requested path to `request.auth.uid`.

## Authentication and authorization

Firebase Authentication manages registration, verification, recovery and the browser session. Registration creates the profile document plus Personal and Work space documents in one Firestore batch. Firestore Rules verify `request.auth.uid` against the requested user path; client-supplied user IDs are not trusted.

## Future Google workflow

An authenticated user starts OAuth from a server route. A cryptographically bound state record links the callback to that user and requested product scope. The callback exchanges the code server-side and stores encrypted refresh credentials in an owner-scoped integration record. Calendar uses stable mapping records and incremental sync tokens; Gmail fetches mail on demand and persists references rather than mailbox copies; Drive writes reports/backups only to that user's selected folder. No OAuth secret or refresh token enters browser storage.

## Core ERD

```text
Firebase Auth user 1──1 users/{uid}
                         ├──* spaces/{spaceId}
                         ├──* tasks/{taskId}
                         ├──* integrations/{integrationId}
                         └──* reports / backups / notification_logs
Ownership checks resolve to request.auth.uid == {uid}
```

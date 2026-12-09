import type { Metadata } from "next";
import Link from "next/link";
import { MonoLogo } from "@/components/mono-logo";

export const metadata: Metadata = {
  title: "Privacy Policy — MONO",
  description: "How MONO handles and protects your personal data and Google Calendar integration.",
};

export default function PrivacyPage() {
  return (
    <main className="legal-shell">
      <article className="legal-card">
        <header className="legal-header">
          <Link href="/" className="brand-row">
            <MonoLogo size={38} />
            <span className="brand">MONO</span>
          </Link>
          <Link href="/login" className="btn-secondary">
            Open App
          </Link>
        </header>

        <p className="eyebrow">PRIVACY POLICY</p>
        <h1>Your data stays yours.</h1>
        <p className="muted">Effective date: December 9, 2026</p>

        <section className="legal-section">
          <h2>1. Information We Collect</h2>
          <p>
            When you create a MONO account, we store your email address, display
            name, timezone preference, spaces, tasks, subtasks, and optional
            monthly reflections in Firebase Authentication and Cloud Firestore
            scoped strictly to your user ID.
          </p>
        </section>

        <section className="legal-section">
          <h2>2. Google Calendar Integration &amp; Google User Data</h2>
          <p>
            Connecting Google Calendar is completely optional. When you choose
            to connect your Google account, MONO requests access only to:
          </p>
          <ul>
            <li>
              <code>https://www.googleapis.com/auth/calendar.events</code> and{" "}
              <code>https://www.googleapis.com/auth/calendar.readonly</code> — to
              list your calendars and synchronize scheduled tasks and events
              between MONO and the calendar you select.
            </li>
            <li>
              <code>https://www.googleapis.com/auth/userinfo.email</code> — to
              display which Google account you connected in Settings.
            </li>
          </ul>
          <p>
            MONO&apos;s use and transfer of information received from Google APIs
            adheres to the{" "}
            <a
              className="text-link"
              href="https://developers.google.com/terms/api-services-user-data-policy"
              target="_blank"
              rel="noreferrer"
            >
              Google API Services User Data Policy
            </a>
            , including the Limited Use requirements. We never sell, share, or
            use your Google Calendar data for advertising or AI model training.
          </p>
        </section>

        <section className="legal-section">
          <h2>3. Security &amp; Token Storage</h2>
          <p>
            OAuth refresh and access tokens are encrypted on the server using
            AES-256-GCM before storage and are never exposed to browser
            localStorage or other users. Every user&apos;s records are isolated
            by authenticated user ID.
          </p>
        </section>

        <section className="legal-section">
          <h2>4. Revoking Access &amp; Exporting Data</h2>
          <p>
            You can disconnect Google Calendar at any time from{" "}
            <strong>Settings → Google Calendar → Disconnect</strong>, which
            revokes the OAuth token and deletes stored credentials. You can also
            export a full JSON backup of your workspace from{" "}
            <strong>Archive &amp; Reports</strong>.
          </p>
        </section>
      </article>
    </main>
  );
}


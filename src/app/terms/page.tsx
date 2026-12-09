import type { Metadata } from "next";
import Link from "next/link";
import { MonoLogo } from "@/components/mono-logo";

export const metadata: Metadata = {
  title: "Terms of Service — MONO",
  description: "Terms of Service for using the MONO productivity platform.",
};

export default function TermsPage() {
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

        <p className="eyebrow">TERMS OF SERVICE</p>
        <h1>Terms of Use</h1>
        <p className="muted">Effective date: December 9, 2026</p>

        <section className="legal-section">
          <h2>1. Acceptance of Terms</h2>
          <p>
            By registering for or using MONO, you agree to use the service
            responsibly and in compliance with applicable laws. You are
            responsible for maintaining the confidentiality of your account
            credentials.
          </p>
        </section>

        <section className="legal-section">
          <h2>2. Your Content &amp; Integrations</h2>
          <p>
            You retain full ownership of all tasks, spaces, notes, reports, and
            calendar events you create or synchronize through MONO. When you
            connect third-party services such as Google Calendar, you authorize
            MONO to read and update events on your selected calendar solely to
            provide synchronization features you initiate.
          </p>
        </section>

        <section className="legal-section">
          <h2>3. Availability &amp; Backups</h2>
          <p>
            MONO provides built-in PDF reporting and versioned JSON backup
            exports so you can retain local copies of your workspace at any
            time. The service is provided &ldquo;as is&rdquo; without warranties
            of uninterrupted availability.
          </p>
        </section>

        <section className="legal-section">
          <h2>4. Termination</h2>
          <p>
            You may stop using MONO, disconnect integrations, or export your
            data at any time. See our{" "}
            <Link className="text-link" href="/privacy">
              Privacy Policy
            </Link>{" "}
            for details on data handling.
          </p>
        </section>
      </article>
    </main>
  );
}


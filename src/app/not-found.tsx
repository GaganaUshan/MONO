import Link from "next/link";
import { MonoLogo } from "@/components/mono-logo";

export default function NotFound() {
  return (
    <main className="auth-shell">
      <section className="auth-card" style={{ textAlign: "center" }}>
        <div className="brand-row" style={{ justifyContent: "center" }}>
          <MonoLogo size={46} />
          <span className="brand">MONO</span>
        </div>
        <p className="eyebrow">404 — NOT FOUND</p>
        <h1>This page doesn’t exist.</h1>
        <p className="muted" style={{ marginBottom: 22 }}>
          The view you requested moved or isn’t part of your workspace.
        </p>
        <Link className="button" href="/overview">
          Go to Overview
        </Link>
      </section>
    </main>
  );
}

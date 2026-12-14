"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import {
  ArrowRight,
  BarChart3,
  Bell,
  Calendar,
  Feather,
  FolderKanban,
  ShieldCheck,
} from "lucide-react";
import { auth } from "@/lib/firebase";
import { MonoLogo } from "@/components/mono-logo";

const FEATURES = [
  {
    icon: FolderKanban,
    title: "Tasks & Spaces",
    desc: "Organize Personal, Work, and custom Spaces with priorities, subtasks, deadlines, and recurring schedules.",
  },
  {
    icon: Calendar,
    title: "Time-Blocked Calendar & Google Sync",
    desc: "View Daily, Weekly, and Monthly schedules with drag-and-drop rescheduling and optional multi-account Google Calendar sync.",
  },
  {
    icon: Feather,
    title: "Notes & Poetry Studio",
    desc: "A calm writing space for notes, journals, and poetry — turn any verse or excerpt into a 1080p Share Card.",
  },
  {
    icon: BarChart3,
    title: "Insights & Monthly PDF Reports",
    desc: "Track completion trends across spaces and export editorial monthly PDF reports and checksum-verified JSON backups.",
  },
  {
    icon: Bell,
    title: "Smart Push Reminders",
    desc: "Install MONO on your phone or desktop for per-task reminders, daily morning digests, and 7:00 AM auto-sync.",
  },
  {
    icon: ShieldCheck,
    title: "Private Multi-User Architecture",
    desc: "Every user account is strictly isolated with encrypted server-side OAuth credentials and full control to disconnect anytime.",
  },
];

export default function Home() {
  const router = useRouter();

  // Seamlessly take already-signed-in users straight to their workspace
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        router.replace("/overview");
      }
    });
    return unsubscribe;
  }, [router]);

  return (
    <div className="landing-shell">
      <header className="landing-nav">
        <Link href="/" className="brand-row">
          <MonoLogo size={34} />
          <span className="brand">MONO</span>
        </Link>
        <div className="landing-nav-actions">
          <Link href="/login" className="btn-secondary">
            Sign in
          </Link>
          <Link href="/register" className="btn-primary-sm">
            Get started
            <ArrowRight size={14} />
          </Link>
        </div>
      </header>

      <main className="landing-main">
        <section className="landing-hero">
          <span className="landing-badge">Your Life. One System.</span>
          <h1>
            Less switching.
            <br />
            Less forgetting.
            <br />
            <span>More doing.</span>
          </h1>
          <p className="landing-subtitle">
            MONO brings your personal and professional tasks, time-blocked calendar,
            Google Calendar sync, notes &amp; poetry studio, and monthly productivity
            reports into one calm, minimalist workspace.
          </p>
          <div className="landing-cta-row">
            <Link href="/register" className="btn-primary-sm" style={{ padding: "12px 22px", fontSize: 14 }}>
              Create free account
              <ArrowRight size={15} />
            </Link>
            <Link href="/login" className="btn-secondary" style={{ padding: "12px 20px", fontSize: 14 }}>
              Sign in to workspace
            </Link>
          </div>
        </section>

        <section className="landing-grid" aria-label="MONO features">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <div className="landing-card" key={f.title}>
                <div className="landing-card-icon">
                  <Icon size={18} />
                </div>
                <h2>{f.title}</h2>
                <p>{f.desc}</p>
              </div>
            );
          })}
        </section>

        <section className="landing-transparency">
          <ShieldCheck size={18} style={{ color: "var(--accent)", flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Google Calendar Integration &amp; Privacy</strong>
            <p>
              Google Calendar integration in MONO is completely optional. When connected,
              MONO accesses only the calendar you select to display your events alongside
              your tasks and sync MONO-created tasks. We never sell user data or modify
              your external meetings, and you can disconnect and revoke access at any time
              in Settings.
            </p>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <span className="muted" style={{ fontSize: 12.5 }}>
          © {new Date().getFullYear()} MONO — Your Life. One System.
        </span>
        <div className="landing-footer-links">
          <Link href="/privacy" className="text-link">
            Privacy Policy
          </Link>
          <Link href="/terms" className="text-link">
            Terms of Service
          </Link>
          <Link href="/login" className="text-link">
            Sign in
          </Link>
        </div>
      </footer>
    </div>
  );
}

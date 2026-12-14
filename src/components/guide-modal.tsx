"use client";

import { useState } from "react";
import {
  BarChart3,
  BookOpen,
  Calendar,
  Feather,
  HelpCircle,
  ListTodo,
  Smartphone,
  Sparkles,
  X,
} from "lucide-react";
import { MonoLogo } from "./mono-logo";

interface GuideModalProps {
  onClose: () => void;
  onReplayOnboarding?: () => void;
}

type GuideTab = "flow" | "calendar" | "notes" | "mobile";

const GUIDE_TABS: Array<{
  id: GuideTab;
  label: string;
  icon: typeof BookOpen;
}> = [
  { id: "flow", label: "Daily Flow", icon: ListTodo },
  { id: "calendar", label: "Calendar & Sync", icon: Calendar },
  { id: "notes", label: "Notes & Cards", icon: Feather },
  { id: "mobile", label: "Mobile & Tips", icon: Smartphone },
];

export function GuideModal({ onClose, onReplayOnboarding }: GuideModalProps) {
  const [tab, setTab] = useState<GuideTab>("flow");

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="MONO User Guide"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card guide-modal-card">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div className="brand-row">
            <MonoLogo size={30} />
            <div>
              <h2 style={{ margin: 0, fontSize: 17, letterSpacing: "-0.02em" }}>
                MONO Quick Guide
              </h2>
              <span className="muted" style={{ fontSize: 12 }}>
                Your Life. One System.
              </span>
            </div>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={onClose}
            aria-label="Close guide"
          >
            <X size={16} />
          </button>
        </div>

        <div className="segmented" style={{ width: "100%", flexWrap: "wrap" }}>
          {GUIDE_TABS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                style={{
                  flex: 1,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
                className={tab === item.id ? "active" : ""}
                onClick={() => setTab(item.id)}
              >
                <Icon size={13} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: DAILY FLOW */}
        {tab === "flow" && (
          <div className="guide-section-list">
            <div className="guide-item">
              <strong>1. Start on Overview</strong>
              <p>
                Check your daily progress, handle any overdue items from the check-in
                popup, and see your High Priority Focus at a glance.
              </p>
            </div>
            <div className="guide-item">
              <strong>2. Triage in Tasks</strong>
              <p>
                Use the unified <strong>Tasks</strong> tab to filter by{" "}
                <em>Upcoming</em>, <em>By Priority</em>, <em>Overdue</em>,{" "}
                <em>Ongoing</em>, or <em>Completed</em> — plus instant search and a{" "}
                <strong>Date filter</strong>.
              </p>
            </div>
            <div className="guide-item">
              <strong>3. Organize by Spaces</strong>
              <p>
                Keep Personal, Work, or Study areas separate in <strong>Spaces</strong>.
                Each Space can optionally link to its own Google Calendar account.
              </p>
            </div>
            <div className="guide-item">
              <strong>4. Review in Insights & Reports</strong>
              <p>
                Check weekly completion trends in <strong>Insights</strong>, and export
                editorial <strong>Monthly PDF Reports</strong> or checksum-verified{" "}
                <strong>JSON Backups</strong> anytime in <strong>Reports</strong>.
              </p>
            </div>
          </div>
        )}

        {/* TAB 2: CALENDAR & SYNC */}
        {tab === "calendar" && (
          <div className="guide-section-list">
            <div className="guide-item">
              <strong>Click any slot or drag to reschedule</strong>
              <p>
                In <strong>Weekly</strong> or <strong>Daily</strong> view, click an
                empty hour slot to schedule right at that time, or drag any MONO task
                block to another day, hour, or the All-Day strip.
              </p>
            </div>
            <div className="guide-item">
              <strong>Multi-account Google Calendar Sync</strong>
              <p>
                Connect your Personal and Work Google accounts separately in{" "}
                <strong>Settings</strong> or <strong>Spaces</strong>. MONO auto-syncs
                every morning at <strong>7:00 AM</strong> in your local timezone, and
                you can click the top-right <strong>Calendar Sync</strong> pill anytime.
              </p>
            </div>
            <div className="guide-item">
              <strong>Read-safe work meetings & Join Meet</strong>
              <p>
                Meetings pulled from Google Calendar stay untouched on Google (zero
                unwanted invite/update emails). Recurring meetings show cleanly without
                crowding your task list, and Google Meet links appear with a 1-click{" "}
                <strong>Join Meet</strong> button.
              </p>
            </div>
            <div className="guide-item">
              <strong>Done vs. Deleted</strong>
              <p>
                Ticking a task keeps it on the calendar with a strikethrough so you can
                see what you accomplished. Deleting a task removes it completely.
              </p>
            </div>
          </div>
        )}

        {/* TAB 3: NOTES & SHARE CARDS */}
        {tab === "notes" && (
          <div className="guide-section-list">
            <div className="guide-item">
              <strong>Notes, Journals & Poetry Studio</strong>
              <p>
                Open <strong>Notes</strong> in the sidebar to write freely in{" "}
                <em>Editorial Serif</em>, <em>Clean Sans</em>, or{" "}
                <em>Typewriter Mono</em>. Use the expand button for Distraction-Free
                Focus Mode and tag entries as Poem, Note, Journal, Quote, or Idea.
              </p>
            </div>
            <div className="guide-item">
              <strong>Spotify-Style Share Cards</strong>
              <p>
                Click <strong>Share Card</strong> on any note or poem to generate a
                crisp 1080p card in Square (1:1), Story (9:16), or Wide (16:9) across 6
                curated vibes — with your optional profile photo & pen name signature.
              </p>
            </div>
            <div className="guide-item">
              <strong>Task Inbox & Convert to Task</strong>
              <p>
                Switch to the <strong>Task Inbox</strong> tab inside Notes for quick
                unscheduled brain-dumps, or click <strong>To Task</strong> on any note
                to schedule it straight to today.
              </p>
            </div>
          </div>
        )}

        {/* TAB 4: MOBILE & TIPS */}
        {tab === "mobile" && (
          <div className="guide-section-list">
            <div className="guide-item">
              <strong>Install on Phone (PWA)</strong>
              <p>
                On Android (Chrome), tap <strong>Install</strong> when prompted. On
                iPhone (Safari), tap <strong>Share → Add to Home Screen</strong> for a
                full-screen app experience.
              </p>
            </div>
            <div className="guide-item">
              <strong>Push Reminders & Morning Digest</strong>
              <p>
                Enable <strong>Push Notifications</strong> in{" "}
                <strong>Settings → Notifications</strong> to receive per-task reminders
                and a daily morning summary right on your phone or desktop.
              </p>
            </div>
            <div className="guide-item">
              <strong>Make It Yours</strong>
              <p>
                Customize your <strong>Theme</strong> (Dark / Light / System),{" "}
                <strong>Accent Color</strong> (presets or any hex code),{" "}
                <strong>Profile Photo</strong>, and <strong>Pen Name</strong> in{" "}
                <strong>Settings</strong>. Press <kbd>/</kbd> on desktop to jump
                straight to Search.
              </p>
            </div>
          </div>
        )}

        <div className="onboarding-footer">
          {onReplayOnboarding ? (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                onClose();
                onReplayOnboarding();
              }}
            >
              <Sparkles size={14} />
              Replay Welcome Setup
            </button>
          ) : (
            <span className="muted" style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 6 }}>
              <HelpCircle size={13} />
              Always available in Settings
            </span>
          )}
          <button type="button" className="btn-primary-sm" onClick={onClose}>
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}

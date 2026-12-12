"use client";

import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  Globe,
  Palette,
  Sparkles,
} from "lucide-react";
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT,
  normalizeHex,
} from "@/lib/theme-utils";
import { ThemeMode, UserPreferences } from "@/types/mono";
import { MonoLogo } from "./mono-logo";

interface OnboardingModalProps {
  displayName: string;
  preferences: UserPreferences;
  googleConfigured: boolean;
  onUpdateProfile: (displayName: string) => Promise<void>;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  onConnectGoogle: () => Promise<void>;
  onComplete: () => Promise<void>;
}

const COMMON_TIMEZONES = [
  "UTC",
  "Asia/Colombo",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Dubai",
  "Asia/Tokyo",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Australia/Sydney",
];

export function OnboardingModal({
  displayName,
  preferences,
  googleConfigured,
  onUpdateProfile,
  onUpdatePreferences,
  onConnectGoogle,
  onComplete,
}: OnboardingModalProps) {
  const detectedTz =
    Intl.DateTimeFormat().resolvedOptions().timeZone || preferences.timezone || "UTC";

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState(displayName || "");
  const [penName, setPenName] = useState(preferences.penName || "");
  const [timezone, setTimezone] = useState(
    preferences.timezone && preferences.timezone !== "UTC"
      ? preferences.timezone
      : detectedTz
  );
  const [busy, setBusy] = useState(false);

  const tzOptions = Array.from(new Set([detectedTz, timezone, ...COMMON_TIMEZONES]));
  const firstName = (name.trim() || displayName || "there").split(" ")[0];

  const handleNextFromStep2 = async () => {
    setBusy(true);
    try {
      if (name.trim() && name.trim() !== displayName) {
        await onUpdateProfile(name.trim());
      }
      await onUpdatePreferences({
        penName: penName.trim(),
        timezone,
      });
      setStep(3);
    } finally {
      setBusy(false);
    }
  };

  const handleFinish = async () => {
    setBusy(true);
    try {
      await onComplete();
    } finally {
      setBusy(false);
    }
  };

  const handleConnectAndFinish = async () => {
    setBusy(true);
    try {
      await onComplete();
      await onConnectGoogle();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to MONO"
    >
      <div className="modal-card onboarding-card">
        {/* Top Progress Header */}
        <div className="onboarding-head">
          <div className="brand-row">
            <MonoLogo size={32} />
            <span className="brand" style={{ fontSize: 18 }}>
              MONO
            </span>
          </div>
          <div className="onboarding-dots" aria-label={`Step ${step} of 3`}>
            {[1, 2, 3].map((n) => (
              <span
                key={n}
                className={`onboarding-dot ${step >= n ? "active" : ""}`}
              />
            ))}
          </div>
        </div>

        {/* STEP 1: Theme & Accent Color */}
        {step === 1 && (
          <div className="onboarding-body">
            <div>
              <span className="onboarding-kicker">
                <Palette size={12} /> Step 1 of 3 · Personalize
              </span>
              <h2>Welcome, {firstName}.</h2>
              <p className="muted">
                Make MONO feel like yours. Pick your theme and signature accent color
                — everything updates live.
              </p>
            </div>

            <div>
              <span className="share-label">Theme</span>
              <div className="segmented" style={{ width: "100%" }}>
                {(["dark", "light", "system"] as ThemeMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    style={{ flex: 1, textTransform: "capitalize" }}
                    className={preferences.theme === mode ? "active" : ""}
                    onClick={() => onUpdatePreferences({ theme: mode })}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="share-label">Accent color</span>
              <div className="accent-swatches" style={{ marginBottom: 0 }}>
                {ACCENT_PRESETS.map((preset) => {
                  const active =
                    (preferences.accentColor || DEFAULT_ACCENT).toLowerCase() ===
                    preset.hex.toLowerCase();
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      className={`accent-swatch ${active ? "active" : ""}`}
                      style={{ background: preset.hex, width: 32, height: 32 }}
                      title={preset.name}
                      aria-label={preset.name}
                      onClick={() =>
                        onUpdatePreferences({ accentColor: preset.hex })
                      }
                    />
                  );
                })}
                <input
                  type="color"
                  className="accent-color-native"
                  style={{ width: 32, height: 32, borderRadius: 999 }}
                  value={
                    normalizeHex(preferences.accentColor || "") || DEFAULT_ACCENT
                  }
                  title="Pick custom color"
                  onChange={(e) =>
                    onUpdatePreferences({ accentColor: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="onboarding-footer">
              <button
                type="button"
                className="btn-secondary"
                onClick={handleFinish}
                disabled={busy}
              >
                Skip setup
              </button>
              <button
                type="button"
                className="btn-primary-sm"
                onClick={() => setStep(2)}
              >
                Continue
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: Name, Pen Name & Timezone */}
        {step === 2 && (
          <div className="onboarding-body">
            <div>
              <span className="onboarding-kicker">
                <Globe size={12} /> Step 2 of 3 · Profile & Timezone
              </span>
              <h2>Set your rhythm.</h2>
              <p className="muted">
                Confirm your name and timezone so reminders, calendars, and monthly
                reports stay accurate.
              </p>
            </div>

            <div style={{ display: "grid", gap: 12 }}>
              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="onb-name">Your name</label>
                <input
                  id="onb-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="How should MONO greet you?"
                  maxLength={80}
                />
              </div>

              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="onb-pen">Pen name (optional — for poem & note Share Cards)</label>
                <input
                  id="onb-pen"
                  value={penName}
                  onChange={(e) => setPenName(e.target.value)}
                  placeholder="Leave blank to use your display name"
                  maxLength={60}
                />
              </div>

              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="onb-tz">Timezone</label>
                <select
                  id="onb-tz"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                >
                  {tzOptions.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="onboarding-footer">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setStep(1)}
                disabled={busy}
              >
                <ArrowLeft size={14} />
                Back
              </button>
              <button
                type="button"
                className="btn-primary-sm"
                onClick={handleNextFromStep2}
                disabled={busy}
              >
                {busy ? "Saving…" : "Continue"}
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Optional Google Calendar Link */}
        {step === 3 && (
          <div className="onboarding-body">
            <div>
              <span className="onboarding-kicker">
                <Calendar size={12} /> Step 3 of 3 · Calendar Sync (Optional)
              </span>
              <h2>Bring your schedule in.</h2>
              <p className="muted">
                Connect your Google Calendar to view meetings alongside your tasks
                and join Google Meet links in one click. You can also connect
                separate Work & Personal calendars anytime in Settings.
              </p>
            </div>

            <div className="onboarding-highlights">
              <div className="onboarding-highlight">
                <Check size={14} />
                <span>Your Google meetings stay untouched — zero unwanted emails</span>
              </div>
              <div className="onboarding-highlight">
                <Check size={14} />
                <span>Recurring meetings appear cleanly without crowding tasks</span>
              </div>
              <div className="onboarding-highlight">
                <Check size={14} />
                <span>100% optional — MONO works fully without Google</span>
              </div>
            </div>

            <div className="onboarding-footer">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setStep(2)}
                disabled={busy}
              >
                <ArrowLeft size={14} />
                Back
              </button>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleFinish}
                  disabled={busy}
                >
                  Skip for now
                </button>
                {googleConfigured ? (
                  <button
                    type="button"
                    className="btn-primary-sm"
                    onClick={handleConnectAndFinish}
                    disabled={busy}
                  >
                    <Calendar size={14} />
                    Connect Google Calendar
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-primary-sm"
                    onClick={handleFinish}
                    disabled={busy}
                  >
                    <Sparkles size={14} />
                    Start using MONO
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

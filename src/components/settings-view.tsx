"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { type User } from "firebase/auth";
import {
  AlertCircle,
  Bell,
  Calendar,
  CheckCircle2,
  KeyRound,
  Link2,
  Palette,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sun,
  Unlink,
  User as UserIcon,
} from "lucide-react";
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT,
  normalizeHex,
} from "@/lib/theme-utils";
import {
  GoogleIntegrationStatus,
  PRIORITY_LABELS,
  TASK_PRIORITIES,
  TaskPriority,
  ThemeMode,
  UserPreferences,
} from "@/types/mono";

interface SettingsViewProps {
  user: User;
  preferences: UserPreferences;
  onUpdateProfile: (displayName: string) => Promise<void>;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  onPasswordReset: () => Promise<void>;
  onAfterCalendarSync: (msg: string) => void;
  onGoogleStatusUpdate?: (status: GoogleIntegrationStatus) => void;
}

const TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Kolkata",
  "Asia/Colombo",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

export function SettingsView({
  user,
  preferences,
  onUpdateProfile,
  onUpdatePreferences,
  onPasswordReset,
  onAfterCalendarSync,
  onGoogleStatusUpdate,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(user.displayName || "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState("");
  const [hexInput, setHexInput] = useState(
    preferences.accentColor || DEFAULT_ACCENT
  );
  const [hexError, setHexError] = useState("");

  useEffect(() => {
    setHexInput(preferences.accentColor || DEFAULT_ACCENT);
  }, [preferences.accentColor]);

  const [googleStatus, setGoogleStatus] =
    useState<GoogleIntegrationStatus | null>(null);
  const [googleLoading, setGoogleLoading] = useState(true);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState("");

  const fetchGoogleStatus = useCallback(async () => {
    setGoogleLoading(true);
    setGoogleError("");
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/integrations/google/status", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to load integration status.");
      const typed = data as GoogleIntegrationStatus;
      setGoogleStatus(typed);
      onGoogleStatusUpdate?.(typed);
    } catch (err) {
      setGoogleError(
        err instanceof Error ? err.message : "Could not check Google Calendar status."
      );
    } finally {
      setGoogleLoading(false);
    }
  }, [user, onGoogleStatusUpdate]);

  useEffect(() => {
    fetchGoogleStatus();
  }, [fetchGoogleStatus]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setSavingProfile(true);
    setProfileMsg("");
    try {
      await onUpdateProfile(displayName.trim());
      setProfileMsg("Profile updated.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleConnectGoogle = async () => {
    setGoogleBusy(true);
    setGoogleError("");
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/integrations/google/connect", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not start Google OAuth.");
      window.location.assign(data.url);
    } catch (err) {
      setGoogleError(
        err instanceof Error ? err.message : "Could not connect Google Calendar."
      );
      setGoogleBusy(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    setGoogleBusy(true);
    setGoogleError("");
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/integrations/google/disconnect", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Disconnect failed.");
      await fetchGoogleStatus();
      onAfterCalendarSync("Google Calendar disconnected.");
    } catch (err) {
      setGoogleError(
        err instanceof Error ? err.message : "Could not disconnect."
      );
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSelectCalendar = async (calendarId: string) => {
    const cal = googleStatus?.calendars.find((c) => c.id === calendarId);
    setGoogleBusy(true);
    setGoogleError("");
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/integrations/google/calendars", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          selectedCalendarId: calendarId,
          selectedCalendarName: cal?.summary || calendarId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not update calendar.");
      await fetchGoogleStatus();
      onAfterCalendarSync("Synced calendar updated.");
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleToggleTwoWay = async (syncTwoWay: boolean) => {
    setGoogleBusy(true);
    try {
      const token = await user.getIdToken();
      await fetch("/api/integrations/google/calendars", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ syncTwoWay }),
      });
      await fetchGoogleStatus();
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setGoogleBusy(true);
    setGoogleError("");
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/integrations/google/sync", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ timezone: preferences.timezone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Sync failed.");
      await fetchGoogleStatus();
      onAfterCalendarSync(
        `Synced: ${data.log.pushed} pushed, ${data.log.pulled} pulled, ${data.log.conflicts} conflict(s).`
      );
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : "Sync failed.");
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleResolveConflict = async (
    conflictId: string,
    resolution: "mono" | "google"
  ) => {
    setGoogleBusy(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/integrations/google/sync", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          resolveConflict: { conflictId, resolution },
        }),
      });
      if (!res.ok) throw new Error("Could not resolve conflict.");
      await fetchGoogleStatus();
      onAfterCalendarSync(
        `Conflict resolved using ${resolution === "mono" ? "MONO task" : "Google event"}.`
      );
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setGoogleBusy(false);
    }
  };

  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const tzOptions = TIMEZONES.includes(localTz)
    ? TIMEZONES
    : [localTz, ...TIMEZONES];

  return (
    <div style={{ display: "grid", gap: 20, marginTop: 22 }}>
      {/* Profile & Account */}
      <div className="overview-grid" style={{ marginTop: 0 }}>
        <div className="panel">
          <div className="panel-header">
            <h2>
              <UserIcon size={16} />
              Profile & Timezone
            </h2>
          </div>

          <form onSubmit={handleSaveProfile} style={{ display: "grid", gap: 12 }}>
            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="settings-name">Display name</label>
              <input
                id="settings-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={80}
                required
              />
            </div>

            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="settings-email">Email</label>
              <input id="settings-email" value={user.email || ""} disabled />
            </div>

            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="settings-tz">Timezone</label>
              <select
                id="settings-tz"
                value={preferences.timezone}
                onChange={(e) =>
                  onUpdatePreferences({ timezone: e.target.value })
                }
              >
                {tzOptions.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="submit"
                className="btn-primary-sm"
                disabled={savingProfile}
              >
                {savingProfile ? "Saving…" : "Save profile"}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={onPasswordReset}
              >
                <KeyRound size={14} />
                Send password reset email
              </button>
            </div>

            {profileMsg && (
              <div className="success-banner" style={{ marginTop: 4 }}>
                <CheckCircle2 size={15} />
                <span>{profileMsg}</span>
              </div>
            )}
          </form>
        </div>

        {/* Appearance & Productivity */}
        <div className="panel">
          <div className="panel-header">
            <h2>
              <Sun size={16} />
              Appearance & Preferences
            </h2>
          </div>

          <div style={{ display: "grid", gap: 14 }}>
            <div>
              <span
                style={{
                  display: "block",
                  fontSize: 12,
                  color: "var(--text-soft)",
                  marginBottom: 8,
                }}
              >
                Theme
              </span>
              <div className="segmented">
                {(["dark", "light", "system"] as ThemeMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={preferences.theme === mode ? "active" : ""}
                    onClick={() => onUpdatePreferences({ theme: mode })}
                    style={{ textTransform: "capitalize" }}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 12,
                  color: "var(--text-soft)",
                  marginBottom: 8,
                }}
              >
                <Palette size={13} />
                Accent color
              </span>

              <div className="accent-swatches">
                {ACCENT_PRESETS.map((preset) => {
                  const active =
                    (preferences.accentColor || DEFAULT_ACCENT).toLowerCase() ===
                    preset.hex.toLowerCase();
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      className={`accent-swatch ${active ? "active" : ""}`}
                      style={{ background: preset.hex }}
                      title={`${preset.name} (${preset.hex})`}
                      aria-label={`Set accent color to ${preset.name}`}
                      onClick={() => {
                        setHexError("");
                        setHexInput(preset.hex);
                        onUpdatePreferences({ accentColor: preset.hex });
                      }}
                    />
                  );
                })}
              </div>

              <div className="accent-hex-row">
                <input
                  type="color"
                  className="accent-color-native"
                  value={normalizeHex(hexInput) || DEFAULT_ACCENT}
                  aria-label="Pick custom accent color"
                  onChange={(e) => {
                    setHexError("");
                    setHexInput(e.target.value);
                    onUpdatePreferences({ accentColor: e.target.value });
                  }}
                />
                <input
                  type="text"
                  className="input accent-hex-input"
                  value={hexInput}
                  maxLength={7}
                  placeholder="#d7ff5f"
                  aria-label="Accent hex color code"
                  onChange={(e) => {
                    const val = e.target.value;
                    setHexInput(val);
                    const valid = normalizeHex(val);
                    if (valid) {
                      setHexError("");
                      onUpdatePreferences({ accentColor: valid });
                    } else if (val.trim().length >= 4) {
                      setHexError("Use a valid hex code like #5ce1e6");
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: "8px 10px" }}
                  title="Reset to default Acid Lime"
                  onClick={() => {
                    setHexError("");
                    setHexInput(DEFAULT_ACCENT);
                    onUpdatePreferences({ accentColor: DEFAULT_ACCENT });
                  }}
                >
                  <RotateCcw size={13} />
                </button>
              </div>
              {hexError && (
                <p className="muted" style={{ fontSize: 11.5, color: "var(--danger)", marginTop: 4 }}>
                  {hexError}
                </p>
              )}
            </div>

            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="pref-priority">Default task priority</label>
              <select
                id="pref-priority"
                value={preferences.defaultPriority}
                onChange={(e) =>
                  onUpdatePreferences({
                    defaultPriority: e.target.value as TaskPriority,
                  })
                }
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>

            <label className="toggle-row">
              <span>
                <Sliders size={14} /> Compact task list density
              </span>
              <input
                type="checkbox"
                checked={preferences.compactMode}
                onChange={(e) =>
                  onUpdatePreferences({ compactMode: e.target.checked })
                }
              />
            </label>

            <label className="toggle-row">
              <span>
                <Bell size={14} /> Show overdue task check-in on open
              </span>
              <input
                type="checkbox"
                checked={preferences.incompletePopupEnabled}
                onChange={(e) =>
                  onUpdatePreferences({
                    incompletePopupEnabled: e.target.checked,
                  })
                }
              />
            </label>
          </div>
        </div>
      </div>

      {/* Google Calendar Two-Way Sync */}
      <div className="panel">
        <div className="panel-header">
          <h2>
            <Calendar size={16} style={{ color: "var(--accent)" }} />
            Google Calendar — Two-Way Sync
          </h2>
          {googleStatus?.connected ? (
            <span className="pill priority-medium">Connected</span>
          ) : (
            <span className="pill">
              {googleStatus?.configured ? "Disconnected" : "Setup needed"}
            </span>
          )}
        </div>

        {googleLoading ? (
          <p className="muted">Checking Google Calendar integration…</p>
        ) : !googleStatus?.configured ? (
          <div style={{ display: "grid", gap: 12 }}>
            <p className="muted" style={{ fontSize: 13 }}>
              The server-side OAuth 2.0 and two-way sync routes are ready. To
              enable live Google Calendar connections for users, add these
              server-only variables to <code>.env.local</code> and restart the
              dev server:
            </p>
            <div className="code-box">
              {(googleStatus?.missingEnv || []).map((key) => (
                <div key={key}>{key}=...</div>
              ))}
            </div>
            <p className="muted" style={{ fontSize: 12.5 }}>
              Authorized redirect URI for Google Cloud Console:{" "}
              <code>
                {(typeof window !== "undefined"
                  ? window.location.origin
                  : "http://localhost:3000") +
                  "/api/integrations/google/callback"}
              </code>
            </p>
          </div>
        ) : !googleStatus.connected ? (
          <div style={{ display: "grid", gap: 14 }}>
            <p className="muted" style={{ fontSize: 13 }}>
              Connect your own Google account to sync scheduled MONO tasks with
              Google Calendar. Only your authenticated account can access your
              calendar tokens.
            </p>
            <div>
              <button
                type="button"
                className="btn-primary-sm"
                onClick={handleConnectGoogle}
                disabled={googleBusy}
              >
                <Link2 size={14} />
                {googleBusy ? "Redirecting…" : "Connect Google Calendar"}
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 16 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontWeight: 600 }}>
                  {googleStatus.email || "Connected Google Account"}
                </div>
                <div className="muted" style={{ fontSize: 12.5 }}>
                  Last sync:{" "}
                  {googleStatus.lastSyncAt
                    ? new Date(googleStatus.lastSyncAt).toLocaleString()
                    : "Never synced yet"}
                </div>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn-primary-sm"
                  onClick={handleSyncNow}
                  disabled={googleBusy}
                >
                  <RefreshCw size={14} className={googleBusy ? "spin" : ""} />
                  {googleBusy ? "Syncing…" : "Sync now"}
                </button>
                <button
                  type="button"
                  className="btn-danger-sm"
                  onClick={handleDisconnectGoogle}
                  disabled={googleBusy}
                >
                  <Unlink size={14} />
                  Disconnect
                </button>
              </div>
            </div>

            <div className="drawer-grid-2">
              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="google-cal-select">Calendar to synchronize</label>
                <select
                  id="google-cal-select"
                  value={googleStatus.selectedCalendarId || "primary"}
                  onChange={(e) => handleSelectCalendar(e.target.value)}
                  disabled={googleBusy}
                >
                  {googleStatus.calendars.length === 0 ? (
                    <option value="primary">Primary Calendar</option>
                  ) : (
                    googleStatus.calendars.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.summary}
                        {c.primary ? " (Primary)" : ""}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <label className="toggle-row" style={{ alignSelf: "end" }}>
                <span>Enable two-way sync (Google → MONO)</span>
                <input
                  type="checkbox"
                  checked={googleStatus.syncTwoWay}
                  onChange={(e) => handleToggleTwoWay(e.target.checked)}
                  disabled={googleBusy}
                />
              </label>
            </div>

            {googleStatus.conflicts.length > 0 && (
              <div style={{ display: "grid", gap: 8 }}>
                <strong style={{ fontSize: 13 }}>
                  Sync conflicts ({googleStatus.conflicts.length})
                </strong>
                {googleStatus.conflicts.map((c) => (
                  <div className="task-row" key={c.id}>
                    <div className="task-main">
                      <span className="task-title">
                        MONO: &ldquo;{c.monoTitle}&rdquo; vs Google: &ldquo;
                        {c.googleTitle}&rdquo;
                      </span>
                      <span className="task-subline">
                        Both edited since last sync
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => handleResolveConflict(c.id, "mono")}
                    >
                      Keep MONO
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => handleResolveConflict(c.id, "google")}
                    >
                      Keep Google
                    </button>
                  </div>
                ))}
              </div>
            )}

            {googleStatus.history.length > 0 && (
              <div style={{ display: "grid", gap: 6 }}>
                <span className="muted" style={{ fontSize: 12 }}>
                  Recent sync history
                </span>
                {googleStatus.history.slice(0, 4).map((h) => (
                  <div
                    key={h.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 12,
                      color: "var(--muted)",
                    }}
                  >
                    <span>{new Date(h.at).toLocaleString()}</span>
                    <span>
                      +{h.pushed} pushed · +{h.pulled} pulled · {h.deleted}{" "}
                      cancelled
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {(googleError || googleStatus?.lastError) && (
          <div className="error-banner">
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{googleError || googleStatus?.lastError}</span>
          </div>
        )}
      </div>
    </div>
  );
}


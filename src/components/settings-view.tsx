"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  updateProfile,
  type User,
} from "firebase/auth";
import {
  AlertCircle,
  Bell,
  BellRing,
  BookOpen,
  Calendar,
  Camera,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  Link2,
  Lock,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Sliders,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Unlink,
  User as UserIcon,
  X,
} from "lucide-react";
import {
  detectPushSupport,
  disablePushForDevice,
  enablePushForDevice,
  PushSupportState,
  sendTestPush,
} from "@/lib/push-client";
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT,
  normalizeHex,
} from "@/lib/theme-utils";
import {
  GoogleAccountStatus,
  GoogleIntegrationStatus,
  PRIORITY_LABELS,
  Space,
  TASK_PRIORITIES,
  TaskPriority,
  ThemeMode,
  UserPreferences,
} from "@/types/mono";

interface SettingsViewProps {
  user: User;
  photoURL?: string | null;
  spaces: Space[];
  preferences: UserPreferences;
  onUpdateProfile: (displayName: string) => Promise<void>;
  onPhotoChange?: (url: string | null) => void;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  onPasswordReset: () => Promise<void>;
  onAfterCalendarSync: (msg: string) => void;
  onGoogleStatusUpdate?: (status: GoogleIntegrationStatus) => void;
  onOpenGuide?: () => void;
  onReplayOnboarding?: () => void;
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
  photoURL,
  spaces,
  preferences,
  onUpdateProfile,
  onPhotoChange,
  onUpdatePreferences,
  onPasswordReset,
  onAfterCalendarSync,
  onGoogleStatusUpdate,
  onOpenGuide,
  onReplayOnboarding,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(user.displayName || "");
  const [penName, setPenName] = useState(preferences.penName || "");
  const [tagline, setTagline] = useState(preferences.tagline || "");
  const [nicknameInput, setNicknameInput] = useState(
    preferences.aiUserNickname || ""
  );
  const [nicknameSaved, setNicknameSaved] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState("");
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [currentPwd, setCurrentPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [showPwds, setShowPwds] = useState(false);
  const [changingPwd, setChangingPwd] = useState(false);
  const [pwdMsg, setPwdMsg] = useState("");
  const [pwdError, setPwdError] = useState("");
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

  // Push Notifications state
  const [pushSupport, setPushSupport] = useState<PushSupportState>("supported");
  const [pushDeviceCount, setPushDeviceCount] = useState(0);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState("");
  const [pushMsg, setPushMsg] = useState("");

  const fetchPushStatus = useCallback(async () => {
    setPushSupport(detectPushSupport());
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/notifications/subscribe", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { deviceCount?: number };
      setPushDeviceCount(data.deviceCount || 0);
    } catch {
      // Non-blocking
    }
  }, [user]);

  useEffect(() => {
    fetchPushStatus();
  }, [fetchPushStatus]);

  const handleTogglePush = async (enabled: boolean) => {
    setPushBusy(true);
    setPushError("");
    setPushMsg("");
    try {
      if (enabled) {
        await enablePushForDevice(user);
        await onUpdatePreferences({ pushRemindersEnabled: true });
        await fetchPushStatus();
        setPushMsg("Push notifications enabled on this device.");
      } else {
        await disablePushForDevice(user);
        await onUpdatePreferences({ pushRemindersEnabled: false });
        await fetchPushStatus();
        setPushMsg("Push notifications disabled on this device.");
      }
    } catch (err) {
      setPushError(
        err instanceof Error ? err.message : "Could not update push settings."
      );
    } finally {
      setPushBusy(false);
    }
  };

  const handleSendTestPush = async () => {
    setPushBusy(true);
    setPushError("");
    setPushMsg("");
    try {
      const res = await sendTestPush(user);
      setPushMsg(`Test notification sent to ${res.sent} device(s).`);
    } catch (err) {
      setPushError(
        err instanceof Error ? err.message : "Could not send test notification."
      );
    } finally {
      setPushBusy(false);
    }
  };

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
      await onUpdatePreferences({
        penName: penName.trim(),
        tagline: tagline.trim(),
      });
      setProfileMsg("Profile updated.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarUpload = async (file: File) => {
    setAvatarError("");
    if (file.size > 5 * 1024 * 1024) {
      setAvatarError("Please choose an image smaller than 5 MB.");
      return;
    }
    setAvatarBusy(true);
    try {
      const token = await user.getIdToken();
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/profile/avatar", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = (await res.json()) as { photoURL?: string; error?: string };
      if (!res.ok || !data.photoURL) {
        throw new Error(data.error || "Could not upload profile photo.");
      }
      await updateProfile(user, { photoURL: data.photoURL }).catch(() => null);
      onPhotoChange?.(data.photoURL);
      setProfileMsg("Profile photo updated.");
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : "Could not upload profile photo."
      );
    } finally {
      setAvatarBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleAvatarRemove = async () => {
    setAvatarError("");
    setAvatarBusy(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/profile/avatar", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Could not remove profile photo.");
      await updateProfile(user, { photoURL: "" }).catch(() => null);
      onPhotoChange?.(null);
      setProfileMsg("Profile photo removed.");
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : "Could not remove profile photo."
      );
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwdMsg("");
    setPwdError("");
    if (!user.email) {
      setPwdError("No email address associated with this account.");
      return;
    }
    if (newPwd.length < 8) {
      setPwdError("New password must be at least 8 characters.");
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdError("New password and confirmation do not match.");
      return;
    }
    if (newPwd === currentPwd) {
      setPwdError("New password must be different from your current password.");
      return;
    }

    setChangingPwd(true);
    try {
      const cred = EmailAuthProvider.credential(user.email, currentPwd);
      await reauthenticateWithCredential(user, cred);
      await updatePassword(user, newPwd);
      setCurrentPwd("");
      setNewPwd("");
      setConfirmPwd("");
      setPwdMsg("Password updated successfully.");
    } catch (err: unknown) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: string }).code)
          : "";
      if (
        code === "auth/wrong-password" ||
        code === "auth/invalid-credential"
      ) {
        setPwdError("Current password is incorrect.");
      } else if (code === "auth/weak-password") {
        setPwdError("Please choose a stronger password.");
      } else if (code === "auth/too-many-requests") {
        setPwdError("Too many attempts. Please wait a few minutes and try again.");
      } else if (code === "auth/requires-recent-login") {
        setPwdError("Please sign out and sign back in, then try again.");
      } else {
        setPwdError(
          err instanceof Error ? err.message : "Could not update password."
        );
      }
    } finally {
      setChangingPwd(false);
    }
  };

  const [syncingAccountId, setSyncingAccountId] = useState<string | null>(null);

  const handleConnectGoogle = async (spaceId?: string | null) => {
    setGoogleBusy(true);
    setGoogleError("");
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/integrations/google/connect", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ spaceId: spaceId || null }),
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

  const handleDisconnectGoogle = async (accountId: string, email: string) => {
    setGoogleBusy(true);
    setGoogleError("");
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/integrations/google/disconnect", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ accountId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Disconnect failed.");
      await fetchGoogleStatus();
      onAfterCalendarSync(`Disconnected ${email || "Google account"}.`);
    } catch (err) {
      setGoogleError(
        err instanceof Error ? err.message : "Could not disconnect."
      );
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleUpdateAccount = async (
    accountId: string,
    patch: {
      selectedCalendarId?: string;
      selectedCalendarName?: string;
      spaceId?: string | null;
      spaceIds?: string[];
      syncTwoWay?: boolean;
      isMain?: boolean;
      mirrorToMain?: boolean;
    },
    successText?: string
  ) => {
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
        body: JSON.stringify({ accountId, ...patch }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not update settings.");
      await fetchGoogleStatus();
      if (successText) onAfterCalendarSync(successText);
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSyncNow = async (accountId?: string, label?: string) => {
    setGoogleBusy(true);
    setSyncingAccountId(accountId || "all");
    setGoogleError("");
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/integrations/google/sync", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          timezone: preferences.timezone,
          accountId: accountId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Sync failed.");
      await fetchGoogleStatus();
      onAfterCalendarSync(
        `${label || "All calendars"} synced: ${data.log.pushed} pushed, ${data.log.pulled} pulled${
          data.log.deleted ? `, ${data.log.deleted} removed` : ""
        }.`
      );
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : "Sync failed.");
    } finally {
      setGoogleBusy(false);
      setSyncingAccountId(null);
    }
  };

  const handleCleanupDuplicates = async () => {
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
        body: JSON.stringify({ action: "cleanup" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cleanup failed.");
      await fetchGoogleStatus();
      onAfterCalendarSync(
        `Cleaned up ${data.cleanup.duplicatesRemoved} duplicate task(s) and ${data.cleanup.mirrorsRemoved} mirrored calendar event(s).`
      );
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : "Cleanup failed.");
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleResolveConflict = async (
    accountId: string,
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
          resolveConflict: { accountId, conflictId, resolution },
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
            {/* Profile Avatar Upload (Cloudinary) */}
            <div className="profile-avatar-row">
              <div className="profile-avatar-circle">
                {photoURL ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photoURL} alt={user.displayName || "Profile photo"} />
                ) : (
                  <span>
                    {(user.displayName || user.email || "M")[0].toUpperCase()}
                  </span>
                )}
              </div>
              <div style={{ display: "grid", gap: 5, flex: 1, minWidth: 0 }}>
                <strong style={{ fontSize: 13.5 }}>Profile photo</strong>
                <span className="muted" style={{ fontSize: 12 }}>
                  Shown in your sidebar and optionally on poem & note Share Cards.
                </span>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleAvatarUpload(f);
                    }}
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "6px 11px", fontSize: 12 }}
                    disabled={avatarBusy}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Camera size={13} />
                    {avatarBusy
                      ? "Uploading…"
                      : photoURL
                        ? "Change photo"
                        : "Upload photo"}
                  </button>
                  {photoURL && (
                    <button
                      type="button"
                      className="btn-danger-sm"
                      style={{ padding: "6px 10px", fontSize: 12 }}
                      disabled={avatarBusy}
                      onClick={handleAvatarRemove}
                    >
                      <Trash2 size={13} />
                      Remove
                    </button>
                  )}
                </div>
                {avatarError && (
                  <span style={{ fontSize: 12, color: "var(--danger)" }}>
                    {avatarError}
                  </span>
                )}
              </div>
            </div>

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

            <div className="drawer-grid-2">
              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="settings-pen-name">Pen name (optional)</label>
                <input
                  id="settings-pen-name"
                  value={penName}
                  onChange={(e) => setPenName(e.target.value)}
                  placeholder="Used on Share Cards"
                  maxLength={60}
                />
              </div>

              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="settings-tagline">Role / Tagline (optional)</label>
                <input
                  id="settings-tagline"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="e.g. Writer & Designer"
                  maxLength={80}
                />
              </div>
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
                onClick={() => {
                  setPwdError("");
                  setPwdMsg("");
                  setCurrentPwd("");
                  setNewPwd("");
                  setConfirmPwd("");
                  setPwdModalOpen(true);
                }}
              >
                <Lock size={14} />
                Change password
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={onPasswordReset}
              >
                <KeyRound size={14} />
                Send reset email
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

        {/* Change Password Modal Popup */}
        {pwdModalOpen && (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Change password"
            onClick={(e) => {
              if (e.target === e.currentTarget && !changingPwd) {
                setPwdModalOpen(false);
              }
            }}
          >
            <form
              className="modal-card"
              onSubmit={handleChangePassword}
              style={{ display: "grid", gap: 14 }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <h2
                  style={{
                    margin: 0,
                    fontSize: 17,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <Lock size={16} />
                  Change password
                </h2>
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => setShowPwds((v) => !v)}
                    aria-label={showPwds ? "Hide passwords" : "Show passwords"}
                    title={showPwds ? "Hide passwords" : "Show passwords"}
                  >
                    {showPwds ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => setPwdModalOpen(false)}
                    disabled={changingPwd}
                    aria-label="Close"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="pwd-current">Current password</label>
                <input
                  id="pwd-current"
                  type={showPwds ? "text" : "password"}
                  value={currentPwd}
                  onChange={(e) => setCurrentPwd(e.target.value)}
                  autoComplete="current-password"
                  autoFocus
                  required
                />
              </div>

              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="pwd-new">New password</label>
                <input
                  id="pwd-new"
                  type={showPwds ? "text" : "password"}
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  placeholder="Min 8 characters"
                  required
                />
              </div>

              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="pwd-confirm">Confirm new password</label>
                <input
                  id="pwd-confirm"
                  type={showPwds ? "text" : "password"}
                  value={confirmPwd}
                  onChange={(e) => setConfirmPwd(e.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </div>

              {pwdError && (
                <div className="error-banner" style={{ marginTop: 0 }}>
                  <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{pwdError}</span>
                </div>
              )}

              {pwdMsg && (
                <div className="success-banner" style={{ marginTop: 0 }}>
                  <CheckCircle2 size={15} />
                  <span>{pwdMsg}</span>
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: 8,
                  marginTop: 4,
                }}
              >
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setPwdModalOpen(false)}
                  disabled={changingPwd}
                >
                  {pwdMsg ? "Close" : "Cancel"}
                </button>
                <button
                  type="submit"
                  className="btn-primary-sm"
                  disabled={
                    changingPwd || !currentPwd || !newPwd || !confirmPwd
                  }
                >
                  {changingPwd ? "Updating…" : "Update password"}
                </button>
              </div>
            </form>
          </div>
        )}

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

      {/* Mobile & Push Notifications (FCM / Web Push) */}
      <div className="panel">
        <div className="panel-header" style={{ flexWrap: "wrap" }}>
          <h2>
            <BellRing size={16} style={{ color: "var(--accent)" }} />
            Mobile &amp; Push Notifications
          </h2>
          <span className={`pill ${pushDeviceCount > 0 ? "priority-medium" : ""}`}>
            {pushDeviceCount > 0
              ? `${pushDeviceCount} device${pushDeviceCount > 1 ? "s" : ""} active`
              : "Not enabled"}
          </span>
        </div>

        <div style={{ display: "grid", gap: 12 }}>
          <p className="muted" style={{ fontSize: 13 }}>
            Receive native mobile notifications for scheduled task reminders and
            daily morning digests even when MONO is closed.
          </p>

          {pushSupport === "ios_needs_homescreen" && (
            <div className="error-banner" style={{ marginTop: 0 }}>
              <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                On iPhone/iPad, tap <strong>Share → Add to Home Screen</strong>{" "}
                and open MONO from your Home Screen icon to enable push
                notifications.
              </span>
            </div>
          )}

          <div className="drawer-grid-2">
            <label className="toggle-row">
              <span>Enable push reminders on this device</span>
              <input
                type="checkbox"
                checked={preferences.pushRemindersEnabled && pushDeviceCount > 0}
                onChange={(e) => handleTogglePush(e.target.checked)}
                disabled={pushBusy || pushSupport === "unsupported"}
              />
            </label>

            <label className="toggle-row">
              <span>Daily Morning Digest</span>
              <input
                type="checkbox"
                checked={preferences.dailyDigestEnabled !== false}
                onChange={(e) =>
                  onUpdatePreferences({ dailyDigestEnabled: e.target.checked })
                }
                disabled={pushBusy}
              />
            </label>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleSendTestPush}
              disabled={pushBusy || pushDeviceCount === 0}
            >
              <Send size={13} />
              {pushBusy ? "Working…" : "Send test notification"}
            </button>
          </div>

          {pushMsg && (
            <div className="success-banner" style={{ marginTop: 2 }}>
              <CheckCircle2 size={15} />
              <span>{pushMsg}</span>
            </div>
          )}
          {pushError && (
            <div className="error-banner" style={{ marginTop: 2 }}>
              <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{pushError}</span>
            </div>
          )}
        </div>
      </div>

      {/* Google Calendar Multi-Account & Per-Space Sync */}
      <div className="panel">
        <div className="panel-header" style={{ flexWrap: "wrap" }}>
          <h2>
            <Calendar size={16} style={{ color: "var(--accent)" }} />
            Google Calendar — Accounts &amp; Spaces
          </h2>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {googleStatus?.connected && (
              <>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleCleanupDuplicates}
                  disabled={googleBusy}
                  title="Collapse duplicate recurring copies and remove any previously mirrored events"
                >
                  Clean up duplicates
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => handleConnectGoogle(null)}
                  disabled={googleBusy}
                >
                  <Plus size={14} />
                  Add Google Account
                </button>
                <button
                  type="button"
                  className="btn-primary-sm"
                  onClick={() => handleSyncNow()}
                  disabled={googleBusy}
                >
                  <RefreshCw
                    size={14}
                    className={syncingAccountId === "all" ? "spin" : ""}
                  />
                  {syncingAccountId === "all" ? "Syncing all…" : "Sync all"}
                </button>
              </>
            )}
            {!googleStatus?.connected && (
              <span className="pill">
                {googleStatus?.configured ? "Disconnected" : "Setup needed"}
              </span>
            )}
          </div>
        </div>

        {googleLoading ? (
          <p className="muted">Checking Google Calendar integrations…</p>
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
              Connect one or more Google accounts (for example, Personal and Work
              emails) and assign each to a Space. Each account syncs strictly with
              its own calendar — tasks are never copied across email accounts, and
              recurring events stay as a single clean recurring task.
            </p>
            <div>
              <button
                type="button"
                className="btn-primary-sm"
                onClick={() => handleConnectGoogle(null)}
                disabled={googleBusy}
              >
                <Link2 size={14} />
                {googleBusy ? "Redirecting…" : "Connect Google Calendar"}
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 14 }}>
            <p className="muted" style={{ fontSize: 12.5 }}>
              Each Google account syncs strictly with its own assigned Space —
              tasks are never copied into another email&apos;s calendar. All spaces
              appear together inside MONO&apos;s Calendar view.
            </p>

            {googleStatus.accounts.map((acc: GoogleAccountStatus) => {
              const isSyncingThis = syncingAccountId === acc.accountId;

              return (
                <div className="account-sync-card" key={acc.accountId}>
                  <div className="account-sync-top">
                    <div style={{ display: "grid", gap: 3 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        <strong style={{ fontSize: 14 }}>
                          {acc.email || "Google Account"}
                        </strong>
                        {acc.isMain && (
                          <span className="pill priority-medium">
                            <Star size={10} fill="currentColor" />
                            Main calendar
                          </span>
                        )}
                      </div>
                      <span className="muted" style={{ fontSize: 12 }}>
                        Last sync:{" "}
                        {acc.lastSyncAt
                          ? new Date(acc.lastSyncAt).toLocaleString()
                          : "Never synced yet"}
                      </span>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {!acc.isMain && (
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: "6px 10px", fontSize: 12 }}
                          onClick={() =>
                            handleUpdateAccount(
                              acc.accountId,
                              { isMain: true },
                              `${acc.email} set as Main calendar.`
                            )
                          }
                          disabled={googleBusy}
                        >
                          Set as Main
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: "6px 10px", fontSize: 12 }}
                        onClick={() => handleSyncNow(acc.accountId, acc.email)}
                        disabled={googleBusy}
                      >
                        <RefreshCw
                          size={13}
                          className={isSyncingThis ? "spin" : ""}
                        />
                        {isSyncingThis ? "Syncing…" : "Sync"}
                      </button>
                      <button
                        type="button"
                        className="btn-danger-sm"
                        style={{ padding: "6px 10px", fontSize: 12 }}
                        onClick={() =>
                          handleDisconnectGoogle(acc.accountId, acc.email)
                        }
                        disabled={googleBusy}
                      >
                        <Unlink size={13} />
                        Disconnect
                      </button>
                    </div>
                  </div>

                  <div className="drawer-grid-2">
                    <div className="field" style={{ margin: 0 }}>
                      <label>
                        Assigned Spaces (select 1 or more)
                      </label>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 6,
                          paddingTop: 2,
                        }}
                      >
                        {(() => {
                          const assigned =
                            Array.isArray(acc.spaceIds) && acc.spaceIds.length > 0
                              ? acc.spaceIds
                              : acc.spaceId
                                ? [acc.spaceId]
                                : [];
                          const allUnlinked = assigned.length === 0;
                          return (
                            <>
                              <button
                                type="button"
                                className={
                                  allUnlinked ? "btn-primary-sm" : "btn-secondary"
                                }
                                style={{ padding: "5px 10px", fontSize: 11.5 }}
                                disabled={googleBusy}
                                onClick={() =>
                                  handleUpdateAccount(
                                    acc.accountId,
                                    { spaceIds: [] },
                                    "Set to sync all unlinked spaces."
                                  )
                                }
                              >
                                All unlinked
                              </button>
                              {spaces.map((s) => {
                                const active = assigned.includes(s.id);
                                return (
                                  <button
                                    key={s.id}
                                    type="button"
                                    className={
                                      active ? "btn-primary-sm" : "btn-secondary"
                                    }
                                    style={{ padding: "5px 10px", fontSize: 11.5 }}
                                    disabled={googleBusy}
                                    onClick={() => {
                                      const nextIds = active
                                        ? assigned.filter((id) => id !== s.id)
                                        : [...assigned, s.id];
                                      handleUpdateAccount(
                                        acc.accountId,
                                        { spaceIds: nextIds },
                                        nextIds.length > 0
                                          ? `Synced ${nextIds.length} space(s) to ${acc.email || "account"}.`
                                          : "Set to sync all unlinked spaces."
                                      );
                                    }}
                                  >
                                    {active ? "✓ " : ""}
                                    {s.name}
                                  </button>
                                );
                              })}
                            </>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="field" style={{ margin: 0 }}>
                      <label htmlFor={`cal-${acc.accountId}`}>
                        Google Calendar
                      </label>
                      <select
                        id={`cal-${acc.accountId}`}
                        value={acc.selectedCalendarId || "primary"}
                        onChange={(e) => {
                          const cal = acc.calendars.find(
                            (c) => c.id === e.target.value
                          );
                          handleUpdateAccount(
                            acc.accountId,
                            {
                              selectedCalendarId: e.target.value,
                              selectedCalendarName:
                                cal?.summary || e.target.value,
                            },
                            "Synced calendar updated."
                          );
                        }}
                        disabled={googleBusy}
                      >
                        {acc.calendars.length === 0 ? (
                          <option value="primary">Primary Calendar</option>
                        ) : (
                          acc.calendars.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.summary}
                              {c.primary ? " (Primary)" : ""}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  </div>

                  <label className="toggle-row">
                    <span>Two-way sync (Google → MONO)</span>
                    <input
                      type="checkbox"
                      checked={acc.syncTwoWay}
                      onChange={(e) =>
                        handleUpdateAccount(acc.accountId, {
                          syncTwoWay: e.target.checked,
                        })
                      }
                      disabled={googleBusy}
                    />
                  </label>

                  {acc.conflicts.length > 0 && (
                    <div style={{ display: "grid", gap: 8 }}>
                      <strong style={{ fontSize: 12.5 }}>
                        Sync conflicts ({acc.conflicts.length})
                      </strong>
                      {acc.conflicts.map((c) => (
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
                            onClick={() =>
                              handleResolveConflict(acc.accountId, c.id, "mono")
                            }
                          >
                            Keep MONO
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() =>
                              handleResolveConflict(acc.accountId, c.id, "google")
                            }
                          >
                            Keep Google
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {acc.history.length > 0 && (
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: 11.5,
                        color: "var(--muted)",
                        paddingTop: 4,
                        borderTop: "1px solid var(--line)",
                      }}
                    >
                      <span>
                        Latest sync: {new Date(acc.history[0].at).toLocaleString()}
                      </span>
                      <span>
                        +{acc.history[0].pushed} pushed · +{acc.history[0].pulled}{" "}
                        pulled · {acc.history[0].deleted} removed
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {(googleError || googleStatus?.lastError) && (
          <div className="error-banner">
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{googleError || googleStatus?.lastError}</span>
          </div>
        )}
      </div>

      {/* Mino — AI Voice Companion Settings */}
      <div className="panel">
        <div className="panel-header">
          <h2>
            <Sparkles size={16} />
            Mino — Voice Companion
          </h2>
          <span className="count-chip">
            {preferences.aiCompanionEnabled !== false ? "Active" : "Off"}
          </span>
        </div>

        <p className="muted" style={{ fontSize: 13, marginBottom: 14 }}>
          Meet Mino — your energetic, understanding, and caring MONO companion,
          always here to chat, cheer you on, and gently keep your day on track.
        </p>

        <div style={{ display: "grid", gap: 12 }}>
          <label className="toggle-row">
            <span>Show floating Mino companion</span>
            <input
              type="checkbox"
              checked={preferences.aiCompanionEnabled !== false}
              onChange={(e) =>
                onUpdatePreferences({ aiCompanionEnabled: e.target.checked })
              }
            />
          </label>

          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="ai-user-nickname">
              What should Mino call you? (optional)
            </label>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                id="ai-user-nickname"
                value={nicknameInput}
                onChange={(e) => {
                  setNicknameInput(e.target.value);
                  setNicknameSaved(false);
                }}
                placeholder={
                  (user.displayName || "").trim().split(" ")[0] ||
                  "e.g. your nickname"
                }
                maxLength={40}
              />
              <button
                type="button"
                className="btn-secondary"
                onClick={async () => {
                  await onUpdatePreferences({
                    aiUserNickname: nicknameInput.trim(),
                  });
                  setNicknameSaved(true);
                }}
              >
                {nicknameSaved ? "Saved ✓" : "Save"}
              </button>
            </div>
          </div>

          <div>
            <span
              style={{
                display: "block",
                fontSize: 12,
                color: "var(--text-soft)",
                marginBottom: 8,
              }}
            >
              Voice response speed
            </span>
            <div className="segmented" style={{ width: "100%" }}>
              <button
                type="button"
                style={{ flex: 1 }}
                className={
                  (preferences.aiVoiceSpeed || "natural") === "natural"
                    ? "active"
                    : ""
                }
                onClick={() => onUpdatePreferences({ aiVoiceSpeed: "natural" })}
              >
                Studio Human Voice (Fish Audio)
              </button>
              <button
                type="button"
                style={{ flex: 1 }}
                className={preferences.aiVoiceSpeed === "fast" ? "active" : ""}
                onClick={() => onUpdatePreferences({ aiVoiceSpeed: "fast" })}
              >
                Instant Device Voice
              </button>
            </div>
          </div>

          <label className="toggle-row">
            <span>Hands-free &ldquo;Hey Mino&rdquo; wake word (with noise cancellation)</span>
            <input
              type="checkbox"
              checked={Boolean(preferences.aiWakeWordEnabled)}
              onChange={(e) =>
                onUpdatePreferences({ aiWakeWordEnabled: e.target.checked })
              }
            />
          </label>

          <label className="toggle-row">
            <span>Auto-speak replies aloud</span>
            <input
              type="checkbox"
              checked={preferences.aiAutoSpeak !== false}
              onChange={(e) =>
                onUpdatePreferences({ aiAutoSpeak: e.target.checked })
              }
            />
          </label>
        </div>
      </div>

      {/* Help, Quick Guide & Welcome Setup */}
      <div className="panel">
        <div className="panel-header">
          <h2>
            <HelpCircle size={16} />
            Guide & Support
          </h2>
        </div>
        <p className="muted" style={{ fontSize: 13, marginBottom: 14 }}>
          Need a refresher on how MONO works, Google Calendar sync, Share Cards, or
          mobile setup? Open the interactive guide or replay the welcome wizard anytime.
        </p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {onOpenGuide && (
            <button
              type="button"
              className="btn-primary-sm"
              onClick={onOpenGuide}
            >
              <BookOpen size={14} />
              Open MONO Quick Guide
            </button>
          )}
          {onReplayOnboarding && (
            <button
              type="button"
              className="btn-secondary"
              onClick={onReplayOnboarding}
            >
              <Sparkles size={14} />
              Replay Welcome Setup
            </button>
          )}
          <button
            type="button"
            className="btn-secondary"
            disabled={exportingBackup}
            onClick={async () => {
              setExportingBackup(true);
              try {
                const token = await user.getIdToken();
                const res = await fetch("/api/backup/export", {
                  headers: { Authorization: `Bearer ${token}` },
                  cache: "no-store",
                });
                if (!res.ok) throw new Error("Backup export failed.");
                const blob = await res.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `mono-backup-${new Date()
                  .toISOString()
                  .slice(0, 10)}.json`;
                a.click();
                URL.revokeObjectURL(url);
                onAfterCalendarSync("Full MONO backup downloaded.");
              } catch (err) {
                setGoogleError(
                  err instanceof Error ? err.message : "Could not export backup."
                );
              } finally {
                setExportingBackup(false);
              }
            }}
          >
            <Download size={14} />
            {exportingBackup ? "Exporting…" : "Download My Backup (JSON)"}
          </button>
        </div>
      </div>
    </div>
  );
}


import crypto from "crypto";
import {
  GoogleAccountStatus,
  GoogleCalendarItem,
  GoogleIntegrationStatus,
  RecurrenceRule,
  SyncConflict,
  SyncLogEntry,
  Task,
} from "@/types/mono";
import { decryptJson, encryptJson } from "./crypto";
import { getServerEnvStatus } from "./env";
import {
  fsCreateDoc,
  fsDeleteDoc,
  fsGetDoc,
  fsListCollection,
  fsPatchFields,
  fsSetDoc,
} from "./firebase-admin";

interface EncryptedTokenRecord {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

interface StoredGoogleIntegration extends Record<string, unknown> {
  email: string;
  encryptedTokens: string;
  selectedCalendarId: string | null;
  selectedCalendarName: string | null;
  spaceId?: string | null;
  spaceIds?: string[];
  isMain?: boolean;
  mirrorToMain?: boolean;
  syncTwoWay: boolean;
  syncToken: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
  conflicts: SyncConflict[];
  history: SyncLogEntry[];
}

interface CalendarMapping extends Record<string, unknown> {
  taskId: string;
  accountId?: string;
  syncSource?: "mono" | "google";
  googleEventId: string;
  calendarId: string;
  mirrorAccountId?: string | null;
  mirrorCalendarId?: string | null;
  mirrorEventId?: string | null;
  etag?: string;
  eventHash?: string;
  lastTaskUpdatedAt?: string;
  lastGoogleUpdatedAt?: string;
  deletedInGoogle?: boolean;
}

interface GoogleEvent {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  hangoutLink?: string;
  conferenceData?: {
    entryPoints?: Array<{
      entryPointType?: string;
      uri?: string;
    }>;
  };
  etag?: string;
  updated?: string;
  recurrence?: string[];
  recurringEventId?: string;
  originalStartTime?: { date?: string; dateTime?: string };
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  extendedProperties?: {
    private?: Record<string, string>;
  };
}

const BYDAY_MAP: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
};

function parseGoogleRecurrence(rules?: string[]): {
  recurrence: RecurrenceRule;
  recurrenceDays: number[] | null;
  recurrenceUntil: string | null;
} {
  if (!Array.isArray(rules) || rules.length === 0) {
    return { recurrence: "none", recurrenceDays: null, recurrenceUntil: null };
  }
  const joined = rules.join(" ").toUpperCase();
  let recurrence: RecurrenceRule = "none";
  if (joined.includes("FREQ=DAILY")) recurrence = "daily";
  else if (joined.includes("FREQ=WEEKLY")) recurrence = "weekly";
  else if (joined.includes("FREQ=MONTHLY")) recurrence = "monthly";
  else if (joined.includes("FREQ=YEARLY")) recurrence = "yearly";

  let recurrenceDays: number[] | null = null;
  const byDayMatch = joined.match(/BYDAY=([A-Z0-9,-]+)/);
  if (byDayMatch && byDayMatch[1]) {
    const parsed = byDayMatch[1]
      .split(",")
      .map((code) => BYDAY_MAP[code.replace(/[^A-Z]/g, "")])
      .filter((n): n is number => typeof n === "number");
    if (parsed.length > 0) {
      recurrenceDays = Array.from(new Set(parsed)).sort((a, b) => a - b);
    }
  }

  let recurrenceUntil: string | null = null;
  const untilMatch = joined.match(/UNTIL=(\d{4})(\d{2})(\d{2})/);
  if (untilMatch) {
    recurrenceUntil = `${untilMatch[1]}-${untilMatch[2]}-${untilMatch[3]}`;
  }

  return { recurrence, recurrenceDays, recurrenceUntil };
}

function extractMeetingUrl(event: GoogleEvent): string | null {
  if (event.hangoutLink) return event.hangoutLink;
  const entry = event.conferenceData?.entryPoints?.find(
    (e) => e.entryPointType === "video" && Boolean(e.uri)
  );
  return entry?.uri || null;
}

const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/userinfo.email",
];

function integrationsCollection(uid: string): string {
  return `users/${uid}/private_integrations`;
}

function integrationDocPath(uid: string, accountId: string): string {
  return `users/${uid}/private_integrations/${accountId}`;
}

function mappingDocPath(uid: string, taskId: string): string {
  return `users/${uid}/calendar_mappings/${taskId}`;
}

function makeAccountId(email: string): string {
  const hash = crypto
    .createHash("sha256")
    .update(email.trim().toLowerCase())
    .digest("hex")
    .slice(0, 14);
  return `acc_${hash}`;
}

async function listStoredIntegrations(
  uid: string
): Promise<Array<StoredGoogleIntegration & { id: string }>> {
  const docs = await fsListCollection<StoredGoogleIntegration>(
    integrationsCollection(uid)
  );
  return docs.filter((d) => Boolean(d.encryptedTokens));
}

export function getGoogleRedirectUri(requestOrigin?: string): string {
  const { appUrl } = getServerEnvStatus(requestOrigin);
  return `${appUrl}/api/integrations/google/callback`;
}

export function buildGoogleAuthUrl(
  state: string,
  requestOrigin?: string
): string {
  const env = getServerEnvStatus(requestOrigin);
  const params = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: getGoogleRedirectUri(requestOrigin),
    response_type: "code",
    access_type: "offline",
    prompt: "select_account consent",
    include_granted_scopes: "true",
    scope: GOOGLE_SCOPES.join(" "),
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeCodeAndStoreIntegration(
  uid: string,
  code: string,
  requestOrigin?: string,
  spaceId?: string | null
): Promise<void> {
  const env = getServerEnvStatus(requestOrigin);
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      redirect_uri: getGoogleRedirectUri(requestOrigin),
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    throw new Error(
      "Could not complete Google Calendar sign-in. Please try connecting again."
    );
  }

  const tokens = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };

  const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  const profile = userRes.ok
    ? ((await userRes.json()) as { email?: string })
    : {};

  const email = (profile.email || "").trim();
  const allExisting = await listStoredIntegrations(uid);

  // Reuse doc if reconnecting the same email; otherwise create a dedicated accountId
  const matchingExisting = email
    ? allExisting.find(
        (a) => (a.email || "").toLowerCase() === email.toLowerCase()
      )
    : allExisting[0];

  const accountId = matchingExisting
    ? matchingExisting.id
    : email
      ? makeAccountId(email)
      : "google";

  let refreshToken = tokens.refresh_token || "";
  if (!refreshToken && matchingExisting?.encryptedTokens) {
    try {
      const prev = decryptJson<EncryptedTokenRecord>(
        matchingExisting.encryptedTokens,
        env.encryptionSecret
      );
      refreshToken = prev.refreshToken;
    } catch {
      // Ignore corrupt previous token
    }
  }

  const encryptedTokens = encryptJson(
    {
      accessToken: tokens.access_token,
      refreshToken,
      expiresAt: Date.now() + tokens.expires_in * 1000,
    } satisfies EncryptedTokenRecord,
    env.encryptionSecret
  );

  // If spaceId was requested, detach that spaceId from any other account
  if (spaceId) {
    for (const other of allExisting) {
      if (other.id === accountId) continue;
      const otherIds = getAccountSpaceIds(other);
      if (otherIds.includes(spaceId)) {
        const remaining = otherIds.filter((id) => id !== spaceId);
        await fsPatchFields(integrationDocPath(uid, other.id), {
          spaceIds: remaining,
          spaceId: remaining[0] ?? null,
        });
      }
    }
  }

  const existingIds = matchingExisting ? getAccountSpaceIds(matchingExisting) : [];
  const mergedSpaceIds = spaceId
    ? Array.from(new Set([...existingIds, spaceId]))
    : existingIds;

  const hasAnyMain = allExisting.some((a) => a.isMain && a.id !== accountId);
  const isMain = matchingExisting?.isMain ?? !hasAnyMain;

  await fsSetDoc(integrationDocPath(uid, accountId), {
    email: email || matchingExisting?.email || "",
    encryptedTokens,
    selectedCalendarId: matchingExisting?.selectedCalendarId || "primary",
    selectedCalendarName:
      matchingExisting?.selectedCalendarName || "Primary Calendar",
    spaceId: mergedSpaceIds[0] ?? null,
    spaceIds: mergedSpaceIds,
    isMain,
    mirrorToMain: false,
    syncTwoWay: matchingExisting?.syncTwoWay ?? true,
    syncToken: matchingExisting?.syncToken || null,
    lastSyncAt: matchingExisting?.lastSyncAt || null,
    lastError: null,
    conflicts: matchingExisting?.conflicts || [],
    history: matchingExisting?.history || [],
  });
}

async function getValidAccessToken(
  uid: string,
  accountId: string
): Promise<{
  accessToken: string;
  integration: StoredGoogleIntegration & { id: string };
}> {
  const env = getServerEnvStatus();
  const integration = await fsGetDoc<StoredGoogleIntegration>(
    integrationDocPath(uid, accountId)
  );
  if (!integration || !integration.encryptedTokens) {
    throw new Error("Google Calendar account is not connected.");
  }

  const record = decryptJson<EncryptedTokenRecord>(
    integration.encryptedTokens,
    env.encryptionSecret
  );

  if (Date.now() < record.expiresAt - 60_000) {
    return { accessToken: record.accessToken, integration };
  }

  if (!record.refreshToken) {
    throw new Error(
      `Refresh token missing for ${integration.email || accountId}. Please reconnect.`
    );
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      refresh_token: record.refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    await fsPatchFields(integrationDocPath(uid, accountId), {
      lastError: "Access was revoked or expired. Please reconnect.",
    });
    throw new Error(
      `Google access expired for ${integration.email || accountId}. Please reconnect.`
    );
  }

  const refreshed = (await res.json()) as {
    access_token: string;
    expires_in: number;
  };
  const updatedEncrypted = encryptJson(
    {
      accessToken: refreshed.access_token,
      refreshToken: record.refreshToken,
      expiresAt: Date.now() + refreshed.expires_in * 1000,
    } satisfies EncryptedTokenRecord,
    env.encryptionSecret
  );

  await fsPatchFields(integrationDocPath(uid, accountId), {
    encryptedTokens: updatedEncrypted,
    lastError: null,
  });

  return { accessToken: refreshed.access_token, integration };
}

export async function listGoogleCalendars(
  uid: string,
  accountId?: string
): Promise<GoogleCalendarItem[]> {
  let targetId = accountId;
  if (!targetId) {
    const all = await listStoredIntegrations(uid);
    targetId = all.find((a) => a.isMain)?.id || all[0]?.id;
  }
  if (!targetId) return [];

  const { accessToken } = await getValidAccessToken(uid, targetId);
  const res = await fetch(
    "https://www.googleapis.com/calendar/v3/users/me/calendarList",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    }
  );
  if (!res.ok) {
    // Gracefully fall back to Primary Calendar on granular OAuth consent (403)
    // or transient Google API hiccups (5xx) so Settings never shows a false error banner
    // when Primary Calendar syncing itself works cleanly.
    if (res.status === 403 || res.status === 404 || res.status >= 500) {
      return [
        {
          id: "primary",
          summary: "Primary Calendar",
          primary: true,
          accessRole: "owner",
        },
      ];
    }
    throw new Error(
      "Google Calendar session expired. Please disconnect and reconnect this account."
    );
  }
  const data = (await res.json()) as { items?: GoogleCalendarItem[] };
  return (data.items || []).map((c) => ({
    id: c.id,
    summary: c.summary,
    primary: c.primary,
    backgroundColor: c.backgroundColor,
    accessRole: c.accessRole,
  }));
}

function getLocalTodayKey(timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
    const y = get("year");
    const m = get("month");
    const d = get("day");
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback
  }
  return new Date().toISOString().slice(0, 10);
}

function advanceRecurringDateToUpcoming(
  startDate: string,
  today: string,
  recurrence: RecurrenceRule,
  recurrenceDays: number[] | null,
  recurrenceUntil: string | null
): string | null {
  if (recurrenceUntil && recurrenceUntil < today) return null;
  if (startDate >= today) return startDate;
  if (recurrence === "none") return null;

  const [sy, sm, sd] = startDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  if (!sy || !sm || !sd || !ty || !tm || !td) return today;

  const pad = (n: number) => String(n).padStart(2, "0");
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const todayDt = new Date(ty, tm - 1, td);
  let nextKey = today;

  if (recurrence === "daily") {
    nextKey = today;
  } else if (recurrence === "weekly") {
    const startDt = new Date(sy, sm - 1, sd);
    const allowedDays =
      Array.isArray(recurrenceDays) && recurrenceDays.length > 0
        ? recurrenceDays
        : [startDt.getDay()];
    for (let offset = 0; offset < 7; offset++) {
      const candidate = new Date(ty, tm - 1, td + offset);
      if (allowedDays.includes(candidate.getDay())) {
        nextKey = fmt(candidate);
        break;
      }
    }
  } else if (recurrence === "monthly") {
    const thisMonthMax = new Date(ty, tm, 0).getDate();
    const candidateThis = new Date(ty, tm - 1, Math.min(sd, thisMonthMax));
    if (candidateThis >= todayDt) {
      nextKey = fmt(candidateThis);
    } else {
      const nextMonthMax = new Date(ty, tm + 1, 0).getDate();
      nextKey = fmt(new Date(ty, tm, Math.min(sd, nextMonthMax)));
    }
  } else if (recurrence === "yearly") {
    const candidateThisYear = new Date(ty, sm - 1, sd);
    nextKey =
      candidateThisYear >= todayDt
        ? fmt(candidateThisYear)
        : fmt(new Date(ty + 1, sm - 1, sd));
  }

  if (recurrenceUntil && nextKey > recurrenceUntil) return null;
  return nextKey;
}

function getAccountSpaceIds(acc: {
  spaceId?: string | null;
  spaceIds?: string[];
}): string[] {
  if (Array.isArray(acc.spaceIds) && acc.spaceIds.length > 0) {
    return Array.from(
      new Set(
        acc.spaceIds.filter((s): s is string => typeof s === "string" && s.length > 0)
      )
    );
  }
  if (typeof acc.spaceId === "string" && acc.spaceId.length > 0) {
    return [acc.spaceId];
  }
  return [];
}

export async function getGoogleStatus(
  uid: string
): Promise<GoogleIntegrationStatus> {
  const env = getServerEnvStatus();
  const empty: GoogleIntegrationStatus = {
    configured: env.configured,
    missingEnv: env.missingEnv,
    connected: false,
    accounts: [],
    mainAccountId: null,
    email: null,
    selectedCalendarId: null,
    selectedCalendarName: null,
    syncTwoWay: true,
    lastSyncAt: null,
    lastError: null,
    calendars: [],
    conflicts: [],
    history: [],
  };

  if (!env.configured) return empty;

  const stored = await listStoredIntegrations(uid);
  if (stored.length === 0) return empty;

  const hasExplicitMain = stored.some((s) => s.isMain);

  const accounts: GoogleAccountStatus[] = await Promise.all(
    stored.map(async (item, index) => {
      let calendars: GoogleCalendarItem[] = [
        {
          id: item.selectedCalendarId || "primary",
          summary: item.selectedCalendarName || "Primary Calendar",
          primary: (item.selectedCalendarId || "primary") === "primary",
          accessRole: "owner",
        },
      ];
      let lastError =
        item.lastError && !/failed to fetch calendars/i.test(item.lastError)
          ? item.lastError
          : null;
      try {
        const fetched = await listGoogleCalendars(uid, item.id);
        if (fetched.length > 0) calendars = fetched;
      } catch (err) {
        lastError =
          err instanceof Error
            ? err.message
            : "Could not refresh Google Calendar list. Your primary calendar is still linked.";
      }

      const isMain = hasExplicitMain ? Boolean(item.isMain) : index === 0;
      const spaceIds = getAccountSpaceIds(item);
      return {
        accountId: item.id,
        email: item.email || "",
        selectedCalendarId: item.selectedCalendarId || "primary",
        selectedCalendarName: item.selectedCalendarName || "Primary Calendar",
        spaceId: spaceIds[0] ?? null,
        spaceIds,
        isMain,
        mirrorToMain: false,
        syncTwoWay: item.syncTwoWay ?? true,
        lastSyncAt: item.lastSyncAt || null,
        lastError,
        calendars,
        conflicts: item.conflicts || [],
        history: (item.history || []).slice(0, 8),
      };
    })
  );

  // Sort Main account first, then alphabetically by email
  accounts.sort((a, b) => {
    if (a.isMain !== b.isMain) return a.isMain ? -1 : 1;
    return a.email.localeCompare(b.email);
  });

  const primary = accounts[0];
  const latestSyncAt =
    accounts
      .map((a) => a.lastSyncAt)
      .filter((x): x is string => Boolean(x))
      .sort()
      .pop() || null;

  return {
    configured: true,
    missingEnv: [],
    connected: true,
    accounts,
    mainAccountId: primary.accountId,
    email: primary.email || null,
    selectedCalendarId: primary.selectedCalendarId,
    selectedCalendarName: primary.selectedCalendarName,
    syncTwoWay: primary.syncTwoWay,
    lastSyncAt: latestSyncAt,
    lastError: accounts.find((a) => a.lastError)?.lastError || null,
    calendars: primary.calendars,
    conflicts: accounts.flatMap((a) => a.conflicts),
    history: primary.history,
  };
}

export async function updateGooglePreferences(
  uid: string,
  updates: {
    accountId?: string;
    selectedCalendarId?: string;
    selectedCalendarName?: string;
    spaceId?: string | null;
    spaceIds?: string[];
    syncTwoWay?: boolean;
    isMain?: boolean;
    mirrorToMain?: boolean;
  }
): Promise<void> {
  const all = await listStoredIntegrations(uid);
  const target = updates.accountId
    ? all.find((a) => a.id === updates.accountId)
    : all.find((a) => a.isMain) || all[0];

  if (!target) {
    throw new Error("Google Calendar account not found.");
  }

  if (updates.isMain) {
    for (const other of all) {
      if (other.id !== target.id && other.isMain) {
        await fsPatchFields(integrationDocPath(uid, other.id), {
          isMain: false,
        });
      }
    }
  }

  const nextSpaceIds: string[] | undefined =
    updates.spaceIds !== undefined
      ? Array.from(
          new Set(
            updates.spaceIds.filter(
              (s): s is string => typeof s === "string" && s.length > 0
            )
          )
        )
      : updates.spaceId !== undefined
        ? updates.spaceId
          ? [updates.spaceId]
          : []
        : undefined;

  if (nextSpaceIds && nextSpaceIds.length > 0) {
    const claimed = new Set(nextSpaceIds);
    for (const other of all) {
      if (other.id === target.id) continue;
      const otherIds = getAccountSpaceIds(other);
      const remaining = otherIds.filter((id) => !claimed.has(id));
      if (remaining.length !== otherIds.length) {
        await fsPatchFields(integrationDocPath(uid, other.id), {
          spaceIds: remaining,
          spaceId: remaining[0] ?? null,
        });
      }
    }
  }

  const calendarChanged =
    updates.selectedCalendarId &&
    updates.selectedCalendarId !== target.selectedCalendarId;

  const patch: Record<string, unknown> = {};
  if (updates.selectedCalendarId !== undefined) {
    patch.selectedCalendarId = updates.selectedCalendarId;
  }
  if (updates.selectedCalendarName !== undefined) {
    patch.selectedCalendarName = updates.selectedCalendarName;
  }
  if (nextSpaceIds !== undefined) {
    patch.spaceIds = nextSpaceIds;
    patch.spaceId = nextSpaceIds[0] ?? null;
  }
  if (updates.syncTwoWay !== undefined) {
    patch.syncTwoWay = updates.syncTwoWay;
  }
  if (updates.isMain !== undefined) {
    patch.isMain = updates.isMain;
    if (updates.isMain) patch.mirrorToMain = false;
  }
  if (updates.mirrorToMain !== undefined) {
    patch.mirrorToMain = updates.mirrorToMain;
  }
  if (calendarChanged) {
    patch.syncToken = null;
  }

  await fsPatchFields(integrationDocPath(uid, target.id), patch);
}

export async function disconnectGoogleIntegration(
  uid: string,
  accountId?: string
): Promise<void> {
  const env = getServerEnvStatus();
  const all = await listStoredIntegrations(uid);
  const target = accountId
    ? all.find((a) => a.id === accountId)
    : all.find((a) => a.isMain) || all[0];

  if (!target) return;

  if (target.encryptedTokens) {
    try {
      const record = decryptJson<EncryptedTokenRecord>(
        target.encryptedTokens,
        env.encryptionSecret
      );
      const tokenToRevoke = record.refreshToken || record.accessToken;
      if (tokenToRevoke) {
        await fetch(
          `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tokenToRevoke)}`,
          { method: "POST" }
        );
      }
    } catch {
      // Proceed with removal even if remote revoke fails
    }
  }

  await fsDeleteDoc(integrationDocPath(uid, target.id));

  // If we removed the Main account, promote the next remaining account to Main
  const remaining = all.filter((a) => a.id !== target.id);
  if (target.isMain && remaining.length > 0) {
    await fsPatchFields(integrationDocPath(uid, remaining[0].id), {
      isMain: true,
      mirrorToMain: false,
    });
  }
}

function computeCalendarFingerprint(task: Task): string {
  return crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        title: task.title || "",
        notes: task.notes || "",
        dueDate: task.dueDate || null,
        scheduledTime: task.scheduledTime || null,
        reminderMinutes:
          typeof task.reminderMinutes === "number" ? task.reminderMinutes : null,
      })
    )
    .digest("hex")
    .slice(0, 16);
}

function buildGoogleEventBody(
  task: Task,
  timezone: string,
  options?: { titlePrefix?: string; isMirror?: boolean }
) {
  const date = task.dueDate!;
  const start = task.scheduledTime
    ? {
        dateTime: `${date}T${task.scheduledTime}:00`,
        timeZone: timezone || "UTC",
      }
    : { date };

  const end = task.scheduledTime
    ? (() => {
        const [hh, mm] = task.scheduledTime.split(":").map(Number);
        const endHour = String((hh + 1) % 24).padStart(2, "0");
        return {
          dateTime: `${date}T${endHour}:${String(mm).padStart(2, "0")}:00`,
          timeZone: timezone || "UTC",
        };
      })()
    : { date };

  const prefix = options?.titlePrefix ? `[${options.titlePrefix}] ` : "";
  const baseTitle = `${prefix}${task.title}`;

  return {
    summary: baseTitle,
    description: task.notes || undefined,
    start,
    end,
    ...(typeof task.reminderMinutes === "number"
      ? {
          reminders: {
            useDefault: false,
            overrides: [{ method: "popup", minutes: task.reminderMinutes }],
          },
        }
      : {}),
    extendedProperties: {
      private: {
        monoTaskId: task.id,
        ...(options?.isMirror ? { monoMirror: "true" } : {}),
      },
    },
  };
}

function extractEventDate(
  event: GoogleEvent,
  timezone?: string
): {
  dueDate: string | null;
  scheduledTime: string | null;
} {
  if (event.start?.date) {
    return { dueDate: event.start.date, scheduledTime: null };
  }
  if (event.start?.dateTime) {
    if (timezone) {
      try {
        const dt = new Date(event.start.dateTime);
        if (!Number.isNaN(dt.getTime())) {
          const parts = new Intl.DateTimeFormat("en-CA", {
            timeZone: timezone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          }).formatToParts(dt);
          const get = (type: string) =>
            parts.find((p) => p.type === type)?.value || "";
          const y = get("year");
          const m = get("month");
          const d = get("day");
          const h = get("hour") === "24" ? "00" : get("hour");
          const min = get("minute");
          if (y && m && d && h && min) {
            return { dueDate: `${y}-${m}-${d}`, scheduledTime: `${h}:${min}` };
          }
        }
      } catch {
        // Fall back to raw ISO parsing below
      }
    }
    const [datePart, timeRest] = event.start.dateTime.split("T");
    const hm = timeRest ? timeRest.slice(0, 5) : null;
    return { dueDate: datePart || null, scheduledTime: hm };
  }
  return { dueDate: null, scheduledTime: null };
}

async function syncSingleAccount(params: {
  uid: string;
  account: StoredGoogleIntegration & { id: string };
  allAccounts: Array<StoredGoogleIntegration & { id: string }>;
  mainAccount: (StoredGoogleIntegration & { id: string }) | null;
  timezone: string;
}): Promise<SyncLogEntry> {
  const { uid, account, allAccounts, mainAccount, timezone } = params;
  const { accessToken, integration } = await getValidAccessToken(
    uid,
    account.id
  );
  const calendarId = integration.selectedCalendarId || "primary";
  const encodedCal = encodeURIComponent(calendarId);

  const [tasks, spaces, mappings] = await Promise.all([
    fsListCollection<Task & Record<string, unknown>>(`users/${uid}/tasks`),
    fsListCollection<{ name: string }>(`users/${uid}/spaces`),
    fsListCollection<CalendarMapping>(`users/${uid}/calendar_mappings`),
  ]);

  const spaceNameById = new Map(spaces.map((s) => [s.id, s.name]));
  const accountSpaceIds = getAccountSpaceIds(integration);
  const defaultSpaceId = accountSpaceIds[0] || spaces[0]?.id || "personal";

  // Determine which spaces have dedicated linked Google accounts
  const boundSpaceIds = new Set(
    allAccounts.flatMap((a) => getAccountSpaceIds(a))
  );

  // Tasks eligible for THIS account:
  // - If account is bound to 1 or more spaceIds -> tasks in any of those spaces
  // - If account is unbound (spaceIds empty) -> tasks in spaces that do NOT have another dedicated account
  const eligibleTasks = tasks.filter((t) => {
    if (!t.dueDate || t.archived) return false;
    if (accountSpaceIds.length > 0) {
      return accountSpaceIds.includes(t.spaceId);
    }
    return !boundSpaceIds.has(t.spaceId);
  });

  // Mappings belonging to THIS account (legacy mappings without accountId belong to main/first account)
  const isDefaultLegacyOwner = !mainAccount || mainAccount.id === account.id;
  const accountMappings = mappings.filter((m) =>
    m.accountId ? m.accountId === account.id : isDefaultLegacyOwner
  );

  const mappingByTask = new Map(accountMappings.map((m) => [m.id, m]));
  const mappingByEvent = new Map(
    accountMappings.map((m) => [m.googleEventId, m])
  );
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const taskByGoogleEventId = new Map(
    tasks
      .filter((t) => typeof t.googleEventId === "string" && t.googleEventId)
      .map((t) => [t.googleEventId as string, t])
  );
  const justPushedEventIds = new Set<string>();

  // Never cross-copy/mirror tasks from other Google accounts into the Main Google account.
  // All spaces already appear together inside MONO's unified Calendar view.
  const shouldMirrorToMain = false;

  const mainAccessToken: string | null = null;
  const mainCalendarId: string | null = null;

  let pushed = 0;
  let pulled = 0;
  let deleted = 0;
  const conflicts: SyncConflict[] = [...(integration.conflicts || [])];

  // 0. Clean up Google events for MONO tasks deleted locally, AND remove MONO tasks previously deleted in Google
  for (const mapping of accountMappings) {
    if (mapping.deletedInGoogle) {
      if (taskById.has(mapping.id)) {
        await fsDeleteDoc(`users/${uid}/tasks/${mapping.id}`).catch(() => null);
        taskById.delete(mapping.id);
        deleted++;
      }
      await fsDeleteDoc(mappingDocPath(uid, mapping.id)).catch(() => null);
      mappingByTask.delete(mapping.id);
      mappingByEvent.delete(mapping.googleEventId);
      continue;
    }

    if (!taskById.has(mapping.id)) {
      // Only delete on Google Calendar if MONO created the event; never delete/cancel external work meetings
      if (mapping.syncSource !== "google") {
        await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
            mapping.calendarId || calendarId
          )}/events/${encodeURIComponent(mapping.googleEventId)}?sendUpdates=none`,
          {
            method: "DELETE",
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        ).catch(() => null);
      }

      await fsDeleteDoc(mappingDocPath(uid, mapping.id));
      mappingByTask.delete(mapping.id);
      mappingByEvent.delete(mapping.googleEventId);
      justPushedEventIds.add(mapping.googleEventId);
      deleted++;
    }
  }

  // Helper to upsert one-way mirror event on Main Calendar
  const upsertMirrorOnMain = async (
    task: Task,
    existingMirrorEventId?: string | null
  ): Promise<{ mirrorEventId: string; mirrorCalendarId: string } | null> => {
    if (!shouldMirrorToMain || !mainAccessToken || !mainCalendarId || !mainAccount) {
      return null;
    }
    const spaceLabel = spaceNameById.get(task.spaceId) || "Space";
    const body = buildGoogleEventBody(task, timezone, {
      titlePrefix: spaceLabel,
      isMirror: true,
    });
    const encodedMainCal = encodeURIComponent(mainCalendarId);
    const url = existingMirrorEventId
      ? `https://www.googleapis.com/calendar/v3/calendars/${encodedMainCal}/events/${encodeURIComponent(
          existingMirrorEventId
        )}`
      : `https://www.googleapis.com/calendar/v3/calendars/${encodedMainCal}/events`;

    const res = await fetch(url, {
      method: existingMirrorEventId ? "PATCH" : "POST",
      headers: {
        Authorization: `Bearer ${mainAccessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    const ev = (await res.json()) as GoogleEvent;
    return { mirrorEventId: ev.id, mirrorCalendarId: mainCalendarId };
  };

  // 1. MONO -> Google: push ONLY MONO-created tasks (never modify Google-originated meetings, Meet links, or attendees)
  for (const task of eligibleTasks) {
    if (task.syncSource === "google") continue;
    const mapping = mappingByTask.get(task.id);

    if (!mapping) {
      if (task.googleEventId && task.googleAccountId === account.id) {
        justPushedEventIds.add(task.googleEventId);
        continue;
      }
      const res = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodedCal}/events?sendUpdates=none`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(buildGoogleEventBody(task, timezone)),
        }
      );
      if (res.ok) {
        const created = (await res.json()) as GoogleEvent;
        const mirror = await upsertMirrorOnMain(task, null);

        const newMapping: CalendarMapping & { id: string } = {
          id: task.id,
          taskId: task.id,
          accountId: account.id,
          googleEventId: created.id,
          calendarId,
          mirrorAccountId: mirror ? mainAccount?.id || null : null,
          mirrorCalendarId: mirror?.mirrorCalendarId || null,
          mirrorEventId: mirror?.mirrorEventId || null,
          etag: created.etag || "",
          eventHash: computeCalendarFingerprint(task),
          lastTaskUpdatedAt: String(task.updatedAt || new Date().toISOString()),
          lastGoogleUpdatedAt: created.updated || new Date().toISOString(),
        };

        await fsSetDoc(mappingDocPath(uid, task.id), {
          taskId: newMapping.taskId,
          accountId: newMapping.accountId,
          syncSource: "mono",
          googleEventId: newMapping.googleEventId,
          calendarId: newMapping.calendarId,
          mirrorAccountId: newMapping.mirrorAccountId,
          mirrorCalendarId: newMapping.mirrorCalendarId,
          mirrorEventId: newMapping.mirrorEventId,
          etag: newMapping.etag,
          eventHash: newMapping.eventHash,
          lastTaskUpdatedAt: newMapping.lastTaskUpdatedAt,
          lastGoogleUpdatedAt: newMapping.lastGoogleUpdatedAt,
        });
        await fsPatchFields(`users/${uid}/tasks/${task.id}`, {
          googleAccountId: account.id,
          googleEventId: created.id,
          googleCalendarId: calendarId,
        });

        mappingByTask.set(task.id, newMapping);
        mappingByEvent.set(created.id, newMapping);
        taskByGoogleEventId.set(created.id, {
          ...task,
          googleAccountId: account.id,
          googleEventId: created.id,
          googleCalendarId: calendarId,
        });
        justPushedEventIds.add(created.id);
        pushed++;
      }
      continue;
    }

    if (mapping.deletedInGoogle) continue;

    const taskUpdated = String(task.updatedAt || "");
    const currentHash = computeCalendarFingerprint(task);
    const needsMirrorBackfill = shouldMirrorToMain && !mapping.mirrorEventId;
    const calendarFieldsChanged = mapping.eventHash
      ? mapping.eventHash !== currentHash
      : Boolean(
          taskUpdated &&
            mapping.lastTaskUpdatedAt &&
            taskUpdated > mapping.lastTaskUpdatedAt
        );

    if (needsMirrorBackfill || calendarFieldsChanged) {
      const res = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodedCal}/events/${encodeURIComponent(
          mapping.googleEventId
        )}?sendUpdates=none`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(buildGoogleEventBody(task, timezone)),
        }
      );
      if (res.ok) {
        const updated = (await res.json()) as GoogleEvent;
        const mirror = await upsertMirrorOnMain(
          task,
          mapping.mirrorEventId || null
        );

        const updatedMapping = {
          ...mapping,
          accountId: account.id,
          mirrorAccountId: mirror
            ? mainAccount?.id || null
            : mapping.mirrorAccountId || null,
          mirrorCalendarId:
            mirror?.mirrorCalendarId || mapping.mirrorCalendarId || null,
          mirrorEventId: mirror?.mirrorEventId || mapping.mirrorEventId || null,
          etag: updated.etag || mapping.etag || "",
          eventHash: currentHash,
          lastTaskUpdatedAt: taskUpdated || mapping.lastTaskUpdatedAt || "",
          lastGoogleUpdatedAt: updated.updated || new Date().toISOString(),
        };
        await fsSetDoc(mappingDocPath(uid, task.id), {
          taskId: updatedMapping.taskId,
          accountId: updatedMapping.accountId,
          googleEventId: updatedMapping.googleEventId,
          calendarId: updatedMapping.calendarId,
          mirrorAccountId: updatedMapping.mirrorAccountId,
          mirrorCalendarId: updatedMapping.mirrorCalendarId,
          mirrorEventId: updatedMapping.mirrorEventId,
          etag: updatedMapping.etag,
          eventHash: updatedMapping.eventHash,
          lastTaskUpdatedAt: updatedMapping.lastTaskUpdatedAt,
          lastGoogleUpdatedAt: updatedMapping.lastGoogleUpdatedAt,
        });
        mappingByTask.set(task.id, updatedMapping);
        mappingByEvent.set(updatedMapping.googleEventId, updatedMapping);
        justPushedEventIds.add(updatedMapping.googleEventId);
        pushed++;
      }
    }
  }

  // 2. Google -> MONO (if two-way enabled)
  let nextSyncToken = integration.syncToken || null;

  if (integration.syncTwoWay !== false) {
    const fetchEventsPage = async (
      syncTok: string | null,
      pageToken?: string | null
    ) => {
      // Do NOT set singleEvents=true so recurring meetings arrive as 1 master event with RRULE
      const params = new URLSearchParams({
        maxResults: "250",
      });
      if (pageToken) {
        params.set("pageToken", pageToken);
      }
      if (syncTok) {
        params.set("syncToken", syncTok);
      } else {
        const min = new Date();
        min.setDate(min.getDate() - 30);
        params.set("timeMin", min.toISOString());
      }
      return fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodedCal}/events?${params.toString()}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: "no-store",
        }
      );
    };

    const fetchAllEvents = async (
      syncTok: string | null
    ): Promise<{
      ok: boolean;
      status: number;
      items: GoogleEvent[];
      nextSyncToken: string | null;
    }> => {
      const items: GoogleEvent[] = [];
      let pageTok: string | null = null;
      let latestSyncToken: string | null = null;
      for (let page = 0; page < 5; page++) {
        const res = await fetchEventsPage(syncTok, pageTok);
        if (!res.ok) {
          return { ok: false, status: res.status, items, nextSyncToken: null };
        }
        const payload = (await res.json()) as {
          items?: GoogleEvent[];
          nextPageToken?: string;
          nextSyncToken?: string;
        };
        if (payload.items?.length) items.push(...payload.items);
        if (payload.nextSyncToken) latestSyncToken = payload.nextSyncToken;
        if (!payload.nextPageToken) break;
        pageTok = payload.nextPageToken;
      }
      return { ok: true, status: 200, items, nextSyncToken: latestSyncToken };
    };

    let eventsResult = await fetchAllEvents(nextSyncToken);
    if (eventsResult.status === 410) {
      nextSyncToken = null;
      eventsResult = await fetchAllEvents(null);
    }

    if (eventsResult.ok) {
      if (eventsResult.nextSyncToken) {
        nextSyncToken = eventsResult.nextSyncToken;
      }

      const seenIds = new Set<string>();
      const itemsToProcess: GoogleEvent[] = [];
      for (const ev of eventsResult.items) {
        if (!seenIds.has(ev.id)) {
          seenIds.add(ev.id);
          itemsToProcess.push(ev);
        }
      }
      // Also reconcile active events from the last 30 days so any missing or newly split
      // recurring meetings (e.g. "This and following events") are guaranteed to appear.
      if (integration.syncToken) {
        const fullResult = await fetchAllEvents(null);
        if (fullResult.ok) {
          for (const ev of fullResult.items) {
            if (!seenIds.has(ev.id)) {
              seenIds.add(ev.id);
              itemsToProcess.push(ev);
            }
          }
          if (fullResult.nextSyncToken) {
            nextSyncToken = fullResult.nextSyncToken;
          }
        }
      }

      // Process master events before recurring exception instances so overrides always find their master
      itemsToProcess.sort((a, b) => {
        const aEx = a.recurringEventId ? 1 : 0;
        const bEx = b.recurringEventId ? 1 : 0;
        return aEx - bEx;
      });

      for (const ev of itemsToProcess) {
        if (justPushedEventIds.has(ev.id)) continue;

        // Loop guard: skip events mirrored by MONO from another Space onto Main Calendar
        if (ev.extendedProperties?.private?.monoMirror === "true") continue;

        // Handle single-occurrence exceptions ("This event" reschedules/cancellations)
        // by storing an override on the 1 master task instead of creating extra tasks
        if (ev.recurringEventId) {
          const masterMap = mappingByEvent.get(ev.recurringEventId);
          const masterTask =
            (masterMap ? taskById.get(masterMap.taskId) : undefined) ||
            taskByGoogleEventId.get(ev.recurringEventId);

          if (masterTask) {
            const origDate =
              ev.originalStartTime?.date ||
              extractEventDate(
                { id: ev.id, start: ev.originalStartTime },
                timezone
              ).dueDate;
            const { dueDate: newDate, scheduledTime: newTime } =
              extractEventDate(ev, timezone);
            const keyDate = origDate || newDate;
            if (keyDate) {
              const existingOverrides = {
                ...(masterTask.recurrenceOverrides || {}),
              };
              if (ev.status === "cancelled") {
                existingOverrides[keyDate] = { cancelled: true };
              } else {
                existingOverrides[keyDate] = {
                  time: newTime,
                  cancelled: false,
                  title: ev.summary
                    ? ev.summary.replace(/^\[Done\]\s*/i, "").slice(0, 280)
                    : undefined,
                };
              }
              await fsPatchFields(`users/${uid}/tasks/${masterTask.id}`, {
                recurrenceOverrides: existingOverrides,
                ...(masterTask.dueDate === keyDate && newTime
                  ? { scheduledTime: newTime }
                  : {}),
                updatedAt: new Date(),
              });
              masterTask.recurrenceOverrides = existingOverrides;
              pulled++;
            }
          }
          continue;
        }

        const existingMap = mappingByEvent.get(ev.id);
        const { recurrence, recurrenceDays, recurrenceUntil } =
          parseGoogleRecurrence(ev.recurrence);
        const meetingUrl = extractMeetingUrl(ev);

        if (ev.status === "cancelled") {
          const targetTaskId =
            existingMap?.taskId || taskByGoogleEventId.get(ev.id)?.id || null;
          if (targetTaskId) {
            await fsDeleteDoc(`users/${uid}/tasks/${targetTaskId}`).catch(() => null);
            taskById.delete(targetTaskId);
            taskByGoogleEventId.delete(ev.id);
            deleted++;
          }
          if (existingMap) {
            await fsDeleteDoc(mappingDocPath(uid, existingMap.id)).catch(() => null);
            mappingByTask.delete(existingMap.id);
            mappingByEvent.delete(ev.id);
          }
          continue;
        }

        const { dueDate, scheduledTime } = extractEventDate(ev, timezone);
        const cleanTitle = (ev.summary || "Untitled event")
          .replace(/^\[Done\]\s*/i, "")
          .slice(0, 280);

        const linkedTask =
          (existingMap ? taskById.get(existingMap.taskId) : undefined) ||
          taskByGoogleEventId.get(ev.id) ||
          tasks.find(
            (t) =>
              !t.archived &&
              !t.googleEventId &&
              t.spaceId === defaultSpaceId &&
              t.dueDate === dueDate &&
              t.title.trim().toLowerCase() === cleanTitle.trim().toLowerCase()
          );

        if (linkedTask) {
          const googleUpdated = ev.updated || "";
          const taskUpdated = String(linkedTask.updatedAt || "");
          const googleChanged = Boolean(
            googleUpdated &&
              existingMap?.lastGoogleUpdatedAt &&
              googleUpdated > existingMap.lastGoogleUpdatedAt
          );
          const taskChanged = Boolean(
            taskUpdated &&
              existingMap?.lastTaskUpdatedAt &&
              taskUpdated > existingMap.lastTaskUpdatedAt
          );

          if (
            linkedTask.syncSource !== "google" &&
            googleChanged &&
            taskChanged &&
            cleanTitle !== linkedTask.title
          ) {
            const alreadyLogged = conflicts.some(
              (c) => c.taskId === linkedTask.id && c.googleEventId === ev.id
            );
            if (!alreadyLogged) {
              conflicts.push({
                id: `${linkedTask.id}_${ev.id}`,
                taskId: linkedTask.id,
                googleEventId: ev.id,
                calendarId,
                monoTitle: linkedTask.title,
                googleTitle: cleanTitle,
                monoDueDate: linkedTask.dueDate || null,
                googleDueDate: dueDate,
                detectedAt: new Date().toISOString(),
              });
            }
            continue;
          }

          const todayLocal = getLocalTodayKey(timezone);
          const effectiveDueDate =
            dueDate && recurrence !== "none" && dueDate < todayLocal
              ? advanceRecurringDateToUpcoming(
                  dueDate,
                  todayLocal,
                  recurrence,
                  recurrenceDays,
                  recurrenceUntil
                )
              : dueDate;

          const fieldsDiffer =
            cleanTitle !== linkedTask.title ||
            linkedTask.syncSource !== "google" ||
            linkedTask.googleEventId !== ev.id ||
            (effectiveDueDate !== null &&
              effectiveDueDate !== (linkedTask.dueDate ?? null)) ||
            scheduledTime !== (linkedTask.scheduledTime ?? null) ||
            recurrence !== (linkedTask.recurrence || "none") ||
            (recurrenceUntil ?? null) !== (linkedTask.recurrenceUntil ?? null) ||
            (meetingUrl && meetingUrl !== (linkedTask.meetingUrl ?? null)) ||
            (recurrenceDays && !linkedTask.recurrenceDays);

          if (googleChanged || !existingMap?.lastGoogleUpdatedAt || fieldsDiffer) {
            await fsPatchFields(`users/${uid}/tasks/${linkedTask.id}`, {
              title: cleanTitle,
              notes: ev.description ?? linkedTask.notes ?? "",
              dueDate: effectiveDueDate ?? linkedTask.dueDate ?? null,
              scheduledTime: scheduledTime ?? null,
              recurrence,
              recurrenceDays,
              recurrenceUntil,
              meetingUrl: meetingUrl ?? linkedTask.meetingUrl ?? null,
              syncSource: "google",
              googleAccountId: account.id,
              googleCalendarId: calendarId,
              googleEventId: ev.id,
              updatedAt: new Date(),
            });
            await fsSetDoc(mappingDocPath(uid, linkedTask.id), {
              taskId: linkedTask.id,
              accountId: account.id,
              syncSource: existingMap?.syncSource || linkedTask.syncSource || "google",
              googleEventId: ev.id,
              calendarId,
              etag: ev.etag || existingMap?.etag || "",
              lastTaskUpdatedAt:
                existingMap?.lastTaskUpdatedAt || new Date().toISOString(),
              lastGoogleUpdatedAt: googleUpdated || new Date().toISOString(),
            });
            pulled++;
          }
        } else if (dueDate) {
          const todayLocal = getLocalTodayKey(timezone);
          // Skip old past one-time Google events (or ended recurring series)
          // so syncing never resurrects months-old overdue tasks!
          if (recurrence === "none" && dueDate < todayLocal) {
            continue;
          }
          if (recurrenceUntil && recurrenceUntil < todayLocal) {
            continue;
          }
          const effectiveDueDate =
            recurrence !== "none" && dueDate < todayLocal
              ? advanceRecurringDateToUpcoming(
                  dueDate,
                  todayLocal,
                  recurrence,
                  recurrenceDays,
                  recurrenceUntil
                )
              : dueDate;
          if (!effectiveDueDate) continue;

          const now = new Date();
          const newTaskId = await fsCreateDoc(`users/${uid}/tasks`, {
            title: cleanTitle,
            notes: ev.description || "",
            spaceId: defaultSpaceId,
            status: "scheduled",
            priority: "medium",
            dueDate: effectiveDueDate,
            scheduledTime,
            recurrence,
            recurrenceDays,
            recurrenceUntil,
            meetingUrl,
            syncSource: "google",
            googleAccountId: account.id,
            googleCalendarId: calendarId,
            googleEventId: ev.id,
            createdAt: now,
            updatedAt: now,
          });
          const createdMap: CalendarMapping & { id: string } = {
            id: newTaskId,
            taskId: newTaskId,
            accountId: account.id,
            syncSource: "google",
            googleEventId: ev.id,
            calendarId,
            etag: ev.etag || "",
            lastTaskUpdatedAt: now.toISOString(),
            lastGoogleUpdatedAt: ev.updated || now.toISOString(),
          };
          await fsSetDoc(mappingDocPath(uid, newTaskId), {
            taskId: createdMap.taskId,
            accountId: createdMap.accountId,
            syncSource: "google",
            googleEventId: createdMap.googleEventId,
            calendarId: createdMap.calendarId,
            etag: createdMap.etag,
            lastTaskUpdatedAt: createdMap.lastTaskUpdatedAt,
            lastGoogleUpdatedAt: createdMap.lastGoogleUpdatedAt,
          });
          mappingByEvent.set(ev.id, createdMap);
          pulled++;
        }
      }
    }
  }

  const logEntry: SyncLogEntry = {
    id: `sync_${Date.now()}`,
    at: new Date().toISOString(),
    pushed,
    pulled,
    deleted,
    conflicts: conflicts.length,
    status: "ok",
  };

  await fsPatchFields(integrationDocPath(uid, account.id), {
    syncToken: nextSyncToken,
    lastSyncAt: logEntry.at,
    lastError: null,
    conflicts,
    history: [logEntry, ...(integration.history || [])].slice(0, 15),
  });

  return logEntry;
}

export async function runTwoWayCalendarSync(
  uid: string,
  timezone = "UTC",
  accountId?: string
): Promise<SyncLogEntry> {
  const allAccounts = await listStoredIntegrations(uid);
  if (allAccounts.length === 0) {
    throw new Error("No Google Calendar accounts connected.");
  }

  const mainAccount =
    allAccounts.find((a) => a.isMain) || allAccounts[0] || null;

  const targets = accountId
    ? allAccounts.filter((a) => a.id === accountId)
    : allAccounts;

  if (targets.length === 0) {
    throw new Error("Selected Google Calendar account not found.");
  }

  let totalPushed = 0;
  let totalPulled = 0;
  let totalDeleted = 0;
  let totalConflicts = 0;

  for (const acc of targets) {
    const res = await syncSingleAccount({
      uid,
      account: acc,
      allAccounts,
      mainAccount,
      timezone,
    });
    totalPushed += res.pushed;
    totalPulled += res.pulled;
    totalDeleted += res.deleted;
    totalConflicts += res.conflicts;
  }

  return {
    id: `sync_${Date.now()}`,
    at: new Date().toISOString(),
    pushed: totalPushed,
    pulled: totalPulled,
    deleted: totalDeleted,
    conflicts: totalConflicts,
    status: "ok",
  };
}

export async function resolveCalendarConflict(
  uid: string,
  conflictId: string,
  resolution: "mono" | "google",
  accountId?: string
): Promise<void> {
  const all = await listStoredIntegrations(uid);
  const target = accountId
    ? all.find((a) => a.id === accountId)
    : all.find((a) => (a.conflicts || []).some((c) => c.id === conflictId));
  if (!target) return;

  const { accessToken, integration } = await getValidAccessToken(
    uid,
    target.id
  );
  const conflict = (integration.conflicts || []).find(
    (c) => c.id === conflictId
  );
  if (!conflict) return;

  const task = await fsGetDoc<Task & Record<string, unknown>>(
    `users/${uid}/tasks/${conflict.taskId}`
  );
  if (task) {
    if (resolution === "google") {
      await fsPatchFields(`users/${uid}/tasks/${task.id}`, {
        title: conflict.googleTitle,
        dueDate: conflict.googleDueDate,
        updatedAt: new Date(),
      });
    } else {
      await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
          conflict.calendarId
        )}/events/${encodeURIComponent(conflict.googleEventId)}?sendUpdates=none`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(buildGoogleEventBody(task, "UTC")),
        }
      );
    }
  }

  await fsPatchFields(integrationDocPath(uid, target.id), {
    conflicts: (integration.conflicts || []).filter((c) => c.id !== conflictId),
  });
}

export async function cleanupDuplicateAndMirroredEvents(uid: string): Promise<{
  mirrorsRemoved: number;
  duplicatesRemoved: number;
}> {
  const [accounts, tasks, mappings] = await Promise.all([
    listStoredIntegrations(uid),
    fsListCollection<Task & Record<string, unknown>>(`users/${uid}/tasks`),
    fsListCollection<CalendarMapping>(`users/${uid}/calendar_mappings`),
  ]);

  let mirrorsRemoved = 0;
  let duplicatesRemoved = 0;

  // 1. Delete any previously mirrored events from Main Calendar silently (sendUpdates=none)
  const tokenCache = new Map<string, string>();
  const getTokenFor = async (accId: string): Promise<string | null> => {
    if (tokenCache.has(accId)) return tokenCache.get(accId)!;
    try {
      const { accessToken } = await getValidAccessToken(uid, accId);
      tokenCache.set(accId, accessToken);
      return accessToken;
    } catch {
      return null;
    }
  };

  for (const mapping of mappings) {
    if (mapping.mirrorEventId && mapping.mirrorAccountId && mapping.mirrorCalendarId) {
      const tok = await getTokenFor(mapping.mirrorAccountId);
      if (tok) {
        const res = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
            mapping.mirrorCalendarId
          )}/events/${encodeURIComponent(mapping.mirrorEventId)}?sendUpdates=none`,
          {
            method: "DELETE",
            headers: { Authorization: `Bearer ${tok}` },
          }
        ).catch(() => null);
        if (res && (res.ok || res.status === 404 || res.status === 410)) {
          mirrorsRemoved++;
        }
      }
      await fsPatchFields(mappingDocPath(uid, mapping.id), {
        mirrorAccountId: null,
        mirrorCalendarId: null,
        mirrorEventId: null,
      });
    }
  }

  // 2. Collapse expanded recurring Google event copies (e.g. abc123_20261210T090000Z) into 1 recurring task
  const groups = new Map<string, Array<Task & { id: string }>>();
  for (const task of tasks) {
    if (task.syncSource !== "google" || !task.googleEventId) continue;
    const baseId = task.googleEventId.includes("_")
      ? task.googleEventId.split("_")[0]
      : task.googleEventId;
    const key = `${task.googleAccountId || "default"}::${baseId}`;
    const list = groups.get(key) || [];
    list.push(task);
    groups.set(key, list);
  }

  for (const [, list] of groups.entries()) {
    if (list.length <= 1) continue;
    // Keep the earliest scheduled upcoming entry, mark it recurring, delete all extra copies
    const sorted = [...list].sort((a, b) =>
      (a.dueDate || "9999").localeCompare(b.dueDate || "9999")
    );
    const keep = sorted[0];
    if (!keep.recurrence || keep.recurrence === "none") {
      await fsPatchFields(`users/${uid}/tasks/${keep.id}`, {
        recurrence: "weekly",
      });
    }
    for (const dup of sorted.slice(1)) {
      await fsDeleteDoc(`users/${uid}/tasks/${dup.id}`);
      await fsDeleteDoc(mappingDocPath(uid, dup.id));
      duplicatesRemoved++;
    }
  }

  // 3. Reset syncToken and disable mirrorToMain on all accounts so next sync pulls master recurring events cleanly
  for (const acc of accounts) {
    await fsPatchFields(integrationDocPath(uid, acc.id), {
      syncToken: null,
      mirrorToMain: false,
    });
  }

  return { mirrorsRemoved, duplicatesRemoved };
}

import {
  GoogleCalendarItem,
  GoogleIntegrationStatus,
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
  syncTwoWay: boolean;
  syncToken: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
  conflicts: SyncConflict[];
  history: SyncLogEntry[];
}

interface CalendarMapping extends Record<string, unknown> {
  taskId: string;
  googleEventId: string;
  calendarId: string;
  etag?: string;
  lastTaskUpdatedAt?: string;
  lastGoogleUpdatedAt?: string;
  deletedInGoogle?: boolean;
}

interface GoogleEvent {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  etag?: string;
  updated?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
}

const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/userinfo.email",
];

function integrationDocPath(uid: string): string {
  return `users/${uid}/private_integrations/google`;
}

function mappingDocPath(uid: string, taskId: string): string {
  return `users/${uid}/calendar_mappings/${taskId}`;
}

export function getGoogleRedirectUri(requestOrigin?: string): string {
  const { appUrl } = getServerEnvStatus(requestOrigin);
  return `${appUrl}/api/integrations/google/callback`;
}

export function buildGoogleAuthUrl(state: string, requestOrigin?: string): string {
  const env = getServerEnvStatus(requestOrigin);
  const params = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: getGoogleRedirectUri(requestOrigin),
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    scope: GOOGLE_SCOPES.join(" "),
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeCodeAndStoreIntegration(
  uid: string,
  code: string,
  requestOrigin?: string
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
    throw new Error(`Google token exchange failed: ${await tokenRes.text()}`);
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

  const existing = await fsGetDoc<StoredGoogleIntegration>(integrationDocPath(uid));
  let refreshToken = tokens.refresh_token || "";
  if (!refreshToken && existing?.encryptedTokens) {
    try {
      const prev = decryptJson<EncryptedTokenRecord>(
        existing.encryptedTokens,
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

  await fsSetDoc(integrationDocPath(uid), {
    email: profile.email || existing?.email || "",
    encryptedTokens,
    selectedCalendarId: existing?.selectedCalendarId || "primary",
    selectedCalendarName: existing?.selectedCalendarName || "Primary Calendar",
    syncTwoWay: existing?.syncTwoWay ?? true,
    syncToken: existing?.syncToken || null,
    lastSyncAt: existing?.lastSyncAt || null,
    lastError: null,
    conflicts: existing?.conflicts || [],
    history: existing?.history || [],
  });
}

async function getValidAccessToken(uid: string): Promise<{
  accessToken: string;
  integration: StoredGoogleIntegration;
}> {
  const env = getServerEnvStatus();
  const integration = await fsGetDoc<StoredGoogleIntegration>(
    integrationDocPath(uid)
  );
  if (!integration || !integration.encryptedTokens) {
    throw new Error("Google Calendar is not connected.");
  }

  const record = decryptJson<EncryptedTokenRecord>(
    integration.encryptedTokens,
    env.encryptionSecret
  );

  if (Date.now() < record.expiresAt - 60_000) {
    return { accessToken: record.accessToken, integration };
  }

  if (!record.refreshToken) {
    throw new Error("Google refresh token missing. Please reconnect Google Calendar.");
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
    await fsSetDoc(integrationDocPath(uid), {
      ...integration,
      lastError: "Access was revoked or expired. Please reconnect Google Calendar.",
    });
    throw new Error("Google access expired or was revoked. Please reconnect.");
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

  await fsSetDoc(integrationDocPath(uid), {
    ...integration,
    encryptedTokens: updatedEncrypted,
    lastError: null,
  });

  return { accessToken: refreshed.access_token, integration };
}

export async function listGoogleCalendars(
  uid: string
): Promise<GoogleCalendarItem[]> {
  const { accessToken } = await getValidAccessToken(uid);
  const res = await fetch(
    "https://www.googleapis.com/calendar/v3/users/me/calendarList",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    }
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch calendars (${res.status}).`);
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

export async function getGoogleStatus(
  uid: string
): Promise<GoogleIntegrationStatus> {
  const env = getServerEnvStatus();
  if (!env.configured) {
    return {
      configured: false,
      missingEnv: env.missingEnv,
      connected: false,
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
  }

  const integration = await fsGetDoc<StoredGoogleIntegration>(
    integrationDocPath(uid)
  );
  if (!integration) {
    return {
      configured: true,
      missingEnv: [],
      connected: false,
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
  }

  let calendars: GoogleCalendarItem[] = [];
  let lastError = integration.lastError || null;
  try {
    calendars = await listGoogleCalendars(uid);
  } catch (err) {
    lastError = err instanceof Error ? err.message : "Could not load calendars.";
  }

  return {
    configured: true,
    missingEnv: [],
    connected: true,
    email: integration.email || null,
    selectedCalendarId: integration.selectedCalendarId || "primary",
    selectedCalendarName: integration.selectedCalendarName || "Primary Calendar",
    syncTwoWay: integration.syncTwoWay ?? true,
    lastSyncAt: integration.lastSyncAt || null,
    lastError,
    calendars,
    conflicts: integration.conflicts || [],
    history: (integration.history || []).slice(0, 10),
  };
}

export async function updateGooglePreferences(
  uid: string,
  updates: {
    selectedCalendarId?: string;
    selectedCalendarName?: string;
    syncTwoWay?: boolean;
  }
): Promise<void> {
  const integration = await fsGetDoc<StoredGoogleIntegration>(
    integrationDocPath(uid)
  );
  if (!integration) {
    throw new Error("Google Calendar is not connected.");
  }

  const calendarChanged =
    updates.selectedCalendarId &&
    updates.selectedCalendarId !== integration.selectedCalendarId;

  await fsSetDoc(integrationDocPath(uid), {
    ...integration,
    selectedCalendarId:
      updates.selectedCalendarId ?? integration.selectedCalendarId,
    selectedCalendarName:
      updates.selectedCalendarName ?? integration.selectedCalendarName,
    syncTwoWay: updates.syncTwoWay ?? integration.syncTwoWay,
    syncToken: calendarChanged ? null : integration.syncToken,
  });
}

export async function disconnectGoogleIntegration(uid: string): Promise<void> {
  const env = getServerEnvStatus();
  const integration = await fsGetDoc<StoredGoogleIntegration>(
    integrationDocPath(uid)
  );
  if (integration?.encryptedTokens) {
    try {
      const record = decryptJson<EncryptedTokenRecord>(
        integration.encryptedTokens,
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
      // Proceed with local removal even if remote revoke fails
    }
  }
  await fsDeleteDoc(integrationDocPath(uid));
}

function buildGoogleEventBody(task: Task, timezone: string) {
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

  return {
    summary: task.status === "completed" ? `[Done] ${task.title}` : task.title,
    description: task.notes || undefined,
    start,
    end,
  };
}

function extractEventDate(event: GoogleEvent): {
  dueDate: string | null;
  scheduledTime: string | null;
} {
  if (event.start?.date) {
    return { dueDate: event.start.date, scheduledTime: null };
  }
  if (event.start?.dateTime) {
    const [datePart, timeRest] = event.start.dateTime.split("T");
    const hm = timeRest ? timeRest.slice(0, 5) : null;
    return { dueDate: datePart || null, scheduledTime: hm };
  }
  return { dueDate: null, scheduledTime: null };
}

export async function runTwoWayCalendarSync(
  uid: string,
  timezone = "UTC"
): Promise<SyncLogEntry> {
  const { accessToken, integration } = await getValidAccessToken(uid);
  const calendarId = integration.selectedCalendarId || "primary";
  const encodedCal = encodeURIComponent(calendarId);

  const [tasks, spaces, mappings] = await Promise.all([
    fsListCollection<Task & Record<string, unknown>>(`users/${uid}/tasks`),
    fsListCollection<{ name: string }>(`users/${uid}/spaces`),
    fsListCollection<CalendarMapping>(`users/${uid}/calendar_mappings`),
  ]);

  const defaultSpaceId = spaces[0]?.id || "personal";
  const mappingByTask = new Map(mappings.map((m) => [m.id, m]));
  const mappingByEvent = new Map(mappings.map((m) => [m.googleEventId, m]));
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const taskByGoogleEventId = new Map(
    tasks
      .filter((t) => typeof t.googleEventId === "string" && t.googleEventId)
      .map((t) => [t.googleEventId as string, t])
  );
  const justPushedEventIds = new Set<string>();

  let pushed = 0;
  let pulled = 0;
  let deleted = 0;
  const conflicts: SyncConflict[] = [...(integration.conflicts || [])];

  // 0. Clean up Google events for MONO tasks that were deleted locally
  for (const mapping of mappings) {
    if (!taskById.has(mapping.id) && !mapping.deletedInGoogle) {
      await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(mapping.calendarId || calendarId)}/events/${encodeURIComponent(mapping.googleEventId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      ).catch(() => null);
      await fsDeleteDoc(mappingDocPath(uid, mapping.id));
      mappingByTask.delete(mapping.id);
      mappingByEvent.delete(mapping.googleEventId);
      justPushedEventIds.add(mapping.googleEventId);
      deleted++;
    }
  }

  // 1. MONO -> Google: push scheduled non-archived tasks
  for (const task of tasks) {
    if (!task.dueDate || task.archived) continue;
    const mapping = mappingByTask.get(task.id);

    if (!mapping) {
      if (task.googleEventId) {
        // Already linked to a Google event (e.g., imported previously)
        justPushedEventIds.add(task.googleEventId);
        continue;
      }
      const res = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodedCal}/events`,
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
        const newMapping: CalendarMapping & { id: string } = {
          id: task.id,
          taskId: task.id,
          googleEventId: created.id,
          calendarId,
          etag: created.etag || "",
          lastTaskUpdatedAt: String(task.updatedAt || new Date().toISOString()),
          lastGoogleUpdatedAt: created.updated || new Date().toISOString(),
        };
        await fsSetDoc(mappingDocPath(uid, task.id), {
          taskId: newMapping.taskId,
          googleEventId: newMapping.googleEventId,
          calendarId: newMapping.calendarId,
          etag: newMapping.etag,
          lastTaskUpdatedAt: newMapping.lastTaskUpdatedAt,
          lastGoogleUpdatedAt: newMapping.lastGoogleUpdatedAt,
        });
        await fsPatchFields(`users/${uid}/tasks/${task.id}`, {
          googleEventId: created.id,
          googleCalendarId: calendarId,
        });
        // Update in-memory maps so Step 2 never creates a duplicate task
        mappingByTask.set(task.id, newMapping);
        mappingByEvent.set(created.id, newMapping);
        taskByGoogleEventId.set(created.id, {
          ...task,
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
    if (taskUpdated && mapping.lastTaskUpdatedAt && taskUpdated > mapping.lastTaskUpdatedAt) {
      const res = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodedCal}/events/${encodeURIComponent(mapping.googleEventId)}`,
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
        const updatedMapping = {
          ...mapping,
          etag: updated.etag || mapping.etag || "",
          lastTaskUpdatedAt: taskUpdated,
          lastGoogleUpdatedAt: updated.updated || new Date().toISOString(),
        };
        await fsSetDoc(mappingDocPath(uid, task.id), {
          taskId: updatedMapping.taskId,
          googleEventId: updatedMapping.googleEventId,
          calendarId: updatedMapping.calendarId,
          etag: updatedMapping.etag,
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
    const fetchEvents = async (syncTok: string | null) => {
      const params = new URLSearchParams({ singleEvents: "true", maxResults: "100" });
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

    let eventsRes = await fetchEvents(nextSyncToken);
    if (eventsRes.status === 410) {
      nextSyncToken = null;
      eventsRes = await fetchEvents(null);
    }

    if (eventsRes.ok) {
      const payload = (await eventsRes.json()) as {
        items?: GoogleEvent[];
        nextSyncToken?: string;
      };
      if (payload.nextSyncToken) nextSyncToken = payload.nextSyncToken;

      for (const ev of payload.items || []) {
        if (justPushedEventIds.has(ev.id)) continue;
        const existingMap = mappingByEvent.get(ev.id);

        if (ev.status === "cancelled") {
          if (existingMap) {
            await fsSetDoc(mappingDocPath(uid, existingMap.taskId), {
              taskId: existingMap.taskId,
              googleEventId: existingMap.googleEventId,
              calendarId: existingMap.calendarId,
              etag: existingMap.etag || "",
              lastTaskUpdatedAt: existingMap.lastTaskUpdatedAt || "",
              lastGoogleUpdatedAt: existingMap.lastGoogleUpdatedAt || "",
              deletedInGoogle: true,
            });
            deleted++;
          }
          continue;
        }

        const { dueDate, scheduledTime } = extractEventDate(ev);
        const cleanTitle = (ev.summary || "Untitled event")
          .replace(/^\[Done\]\s*/i, "")
          .slice(0, 280);

        if (existingMap) {
          const linkedTask = taskById.get(existingMap.taskId);
          if (!linkedTask) continue;

          const googleUpdated = ev.updated || "";
          const taskUpdated = String(linkedTask.updatedAt || "");
          const googleChanged =
            googleUpdated &&
            existingMap.lastGoogleUpdatedAt &&
            googleUpdated > existingMap.lastGoogleUpdatedAt;
          const taskChanged =
            taskUpdated &&
            existingMap.lastTaskUpdatedAt &&
            taskUpdated > existingMap.lastTaskUpdatedAt;

          if (googleChanged && taskChanged && cleanTitle !== linkedTask.title) {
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

          if (googleChanged || !existingMap.lastGoogleUpdatedAt) {
            await fsPatchFields(`users/${uid}/tasks/${linkedTask.id}`, {
              title: cleanTitle,
              notes: ev.description ?? linkedTask.notes ?? "",
              dueDate: dueDate ?? linkedTask.dueDate ?? null,
              scheduledTime: scheduledTime ?? linkedTask.scheduledTime ?? null,
              updatedAt: new Date(),
            });
            await fsSetDoc(mappingDocPath(uid, linkedTask.id), {
              taskId: existingMap.taskId,
              googleEventId: existingMap.googleEventId,
              calendarId: existingMap.calendarId,
              etag: ev.etag || existingMap.etag || "",
              lastTaskUpdatedAt: existingMap.lastTaskUpdatedAt || "",
              lastGoogleUpdatedAt: googleUpdated || new Date().toISOString(),
            });
            pulled++;
          }
        } else if (dueDate) {
          // Extra guard: if a task already references this Google event ID, do not duplicate
          if (taskByGoogleEventId.has(ev.id)) continue;

          const now = new Date();
          const newTaskId = await fsCreateDoc(`users/${uid}/tasks`, {
            title: cleanTitle,
            notes: ev.description || "",
            spaceId: defaultSpaceId,
            status: "scheduled",
            priority: "medium",
            dueDate,
            scheduledTime,
            syncSource: "google",
            googleCalendarId: calendarId,
            googleEventId: ev.id,
            createdAt: now,
            updatedAt: now,
          });
          const createdMap = {
            id: newTaskId,
            taskId: newTaskId,
            googleEventId: ev.id,
            calendarId,
            etag: ev.etag || "",
            lastTaskUpdatedAt: now.toISOString(),
            lastGoogleUpdatedAt: ev.updated || now.toISOString(),
          };
          await fsSetDoc(mappingDocPath(uid, newTaskId), {
            taskId: createdMap.taskId,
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

  await fsSetDoc(integrationDocPath(uid), {
    ...integration,
    syncToken: nextSyncToken,
    lastSyncAt: logEntry.at,
    lastError: null,
    conflicts,
    history: [logEntry, ...(integration.history || [])].slice(0, 15),
  });

  return logEntry;
}

export async function resolveCalendarConflict(
  uid: string,
  conflictId: string,
  resolution: "mono" | "google"
): Promise<void> {
  const { accessToken, integration } = await getValidAccessToken(uid);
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
        )}/events/${encodeURIComponent(conflict.googleEventId)}`,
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

  await fsSetDoc(integrationDocPath(uid), {
    ...integration,
    conflicts: (integration.conflicts || []).filter((c) => c.id !== conflictId),
  });
}


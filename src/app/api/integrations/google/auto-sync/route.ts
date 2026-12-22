import { NextRequest, NextResponse } from "next/server";
import {
  fsListCollection,
  fsPatchFields,
} from "@/lib/server/firebase-admin";
import { runTwoWayCalendarSync } from "@/lib/server/google-calendar";

interface StoredUserDoc extends Record<string, unknown> {
  timezone?: string;
  lastAutoSyncDate?: string;
  lastAutoSyncSlot?: string;
  preferences?: {
    timezone?: string;
  };
}

// 4 daily automatic sync windows in each user's local timezone:
// 2:00 AM, 8:00 AM, 2:00 PM (14:00), and 8:00 PM (20:00)
const AUTO_SYNC_HOURS = [2, 8, 14, 20] as const;

function isAuthorizedCron(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}

function getLocalDateAndHour(timezone: string): {
  dateKey: string;
  hour: number;
} {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hour12: false,
    }).formatToParts(new Date());
    const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
    const y = get("year");
    const m = get("month");
    const d = get("day");
    const h = Number(get("hour")) % 24;
    if (y && m && d) {
      return { dateKey: `${y}-${m}-${d}`, hour: h };
    }
  } catch {
    // Fallback to UTC
  }
  const now = new Date();
  return {
    dateKey: now.toISOString().slice(0, 10),
    hour: now.getUTCHours(),
  };
}

async function handle(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const force = req.nextUrl.searchParams.get("force") === "true";

  try {
    const users = await fsListCollection<StoredUserDoc>("users");
    let syncedUsers = 0;
    let skippedUsers = 0;
    let failedUsers = 0;

    for (const userDoc of users) {
      const uid = userDoc.id;
      const tz = userDoc.preferences?.timezone || userDoc.timezone || "UTC";
      const { dateKey: today, hour } = getLocalDateAndHour(tz);

      // Run 4 times per day in the user's local timezone: 2 AM, 8 AM, 2 PM, 8 PM
      const latestDueHour = [...AUTO_SYNC_HOURS]
        .reverse()
        .find((h) => hour >= h);
      const slotKey =
        latestDueHour !== undefined
          ? `${today}@${String(latestDueHour).padStart(2, "0")}`
          : null;

      if (!force && (!slotKey || userDoc.lastAutoSyncSlot === slotKey)) {
        skippedUsers++;
        continue;
      }

      const integrations = await fsListCollection<Record<string, unknown>>(
        `users/${uid}/private_integrations`
      );
      const hasGoogle = integrations.some((d) => Boolean(d.encryptedTokens));
      if (!hasGoogle) {
        skippedUsers++;
        continue;
      }

      try {
        await runTwoWayCalendarSync(uid, tz);
        await fsPatchFields(`users/${uid}`, {
          lastAutoSyncDate: today,
          ...(slotKey ? { lastAutoSyncSlot: slotKey } : {}),
        });
        syncedUsers++;
      } catch {
        failedUsers++;
      }
    }

    return NextResponse.json({
      ok: true,
      usersChecked: users.length,
      syncedUsers,
      skippedUsers,
      failedUsers,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Auto-sync failed." },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return handle(req);
}

export async function POST(req: NextRequest) {
  return handle(req);
}

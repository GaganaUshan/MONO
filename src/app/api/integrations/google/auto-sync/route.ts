import { NextRequest, NextResponse } from "next/server";
import {
  fsListCollection,
  fsPatchFields,
} from "@/lib/server/firebase-admin";
import { runTwoWayCalendarSync } from "@/lib/server/google-calendar";

interface StoredUserDoc extends Record<string, unknown> {
  timezone?: string;
  lastAutoSyncDate?: string;
  preferences?: {
    timezone?: string;
  };
}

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

      // Run once per day once the user's local clock reaches 7:00 AM (unless forced)
      if (!force && (hour < 7 || userDoc.lastAutoSyncDate === today)) {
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
        await fsPatchFields(`users/${uid}`, { lastAutoSyncDate: today });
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

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerEnvStatus } from "@/lib/server/env";
import { verifyFirebaseIdToken } from "@/lib/server/firebase-admin";
import {
  cleanupDuplicateAndMirroredEvents,
  resolveCalendarConflict,
  runTwoWayCalendarSync,
} from "@/lib/server/google-calendar";

const syncBodySchema = z.object({
  timezone: z.string().optional(),
  accountId: z.string().optional(),
  action: z.enum(["sync", "cleanup"]).optional(),
  resolveConflict: z
    .object({
      accountId: z.string().optional(),
      conflictId: z.string().min(1),
      resolution: z.enum(["mono", "google"]),
    })
    .optional(),
});

export async function POST(req: NextRequest) {
  try {
    const { uid } = await verifyFirebaseIdToken(
      req.headers.get("authorization")
    );
    const env = getServerEnvStatus();
    if (!env.configured) {
      return NextResponse.json(
        {
          error:
            "Google Calendar sync requires server credentials in .env.local.",
          missingEnv: env.missingEnv,
        },
        { status: 503 }
      );
    }

    const raw = await req.json().catch(() => ({}));
    const parsed = syncBodySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid sync request." },
        { status: 400 }
      );
    }

    if (parsed.data.action === "cleanup") {
      const cleanup = await cleanupDuplicateAndMirroredEvents(uid);
      return NextResponse.json({ ok: true, cleanup });
    }

    if (parsed.data.resolveConflict) {
      await resolveCalendarConflict(
        uid,
        parsed.data.resolveConflict.conflictId,
        parsed.data.resolveConflict.resolution,
        parsed.data.resolveConflict.accountId
      );
      return NextResponse.json({ ok: true });
    }

    const log = await runTwoWayCalendarSync(
      uid,
      parsed.data.timezone || "UTC",
      parsed.data.accountId
    );
    return NextResponse.json({ ok: true, log });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Calendar sync failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

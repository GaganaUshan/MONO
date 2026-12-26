import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyFirebaseIdToken } from "@/lib/server/firebase-admin";
import {
  listGoogleCalendars,
  updateGooglePreferences,
} from "@/lib/server/google-calendar";

const patchSchema = z.object({
  accountId: z.string().min(1).optional(),
  selectedCalendarId: z.string().min(1).optional(),
  selectedCalendarName: z.string().min(1).optional(),
  spaceId: z.string().nullable().optional(),
  spaceIds: z.array(z.string().min(1)).max(50).optional(),
  syncTwoWay: z.boolean().optional(),
  isMain: z.boolean().optional(),
  mirrorToMain: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const { uid } = await verifyFirebaseIdToken(
      req.headers.get("authorization")
    );
    const accountId = req.nextUrl.searchParams.get("accountId") || undefined;
    const calendars = await listGoogleCalendars(uid, accountId);
    return NextResponse.json({ calendars });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not fetch calendars.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { uid } = await verifyFirebaseIdToken(
      req.headers.get("authorization")
    );
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid payload." },
        { status: 400 }
      );
    }

    await updateGooglePreferences(uid, parsed.data);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not update preferences.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

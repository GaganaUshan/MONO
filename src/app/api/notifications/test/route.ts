import { NextRequest, NextResponse } from "next/server";
import { verifyFirebaseIdToken } from "@/lib/server/firebase-admin";
import { sendPushToUser } from "@/lib/server/push";

export async function POST(req: NextRequest) {
  try {
    const { uid } = await verifyFirebaseIdToken(
      req.headers.get("authorization")
    );
    const result = await sendPushToUser(uid, {
      title: "MONO Notifications Active",
      body: "You're all set — mobile task reminders and morning digests will appear here.",
      url: "/overview?view=settings",
      tag: `mono-test-${Date.now()}`,
    });

    if (result.sent === 0) {
      return NextResponse.json(
        {
          error:
            "No active push device found for your account. Toggle push reminders on first.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true, sent: result.sent });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Test push failed." },
      { status: 401 }
    );
  }
}

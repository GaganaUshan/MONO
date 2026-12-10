import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyFirebaseIdToken } from "@/lib/server/firebase-admin";
import {
  listUserPushSubscriptions,
  removePushSubscription,
  savePushSubscription,
} from "@/lib/server/push";

const bodySchema = z.object({
  token: z.string().min(20),
  userAgent: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const { uid } = await verifyFirebaseIdToken(
      req.headers.get("authorization")
    );
    const subs = await listUserPushSubscriptions(uid);
    return NextResponse.json({
      configured: Boolean(process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY),
      deviceCount: subs.length,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unauthorized" },
      { status: 401 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const { uid } = await verifyFirebaseIdToken(
      req.headers.get("authorization")
    );
    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid push token." }, { status: 400 });
    }
    await savePushSubscription(
      uid,
      parsed.data.token,
      parsed.data.userAgent || ""
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not subscribe." },
      { status: 401 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { uid } = await verifyFirebaseIdToken(
      req.headers.get("authorization")
    );
    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid push token." }, { status: 400 });
    }
    await removePushSubscription(uid, parsed.data.token);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not unsubscribe." },
      { status: 401 }
    );
  }
}

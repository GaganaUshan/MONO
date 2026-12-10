import { NextRequest, NextResponse } from "next/server";
import { getServerEnvStatus } from "@/lib/server/env";
import { verifyFirebaseIdToken } from "@/lib/server/firebase-admin";
import { disconnectGoogleIntegration } from "@/lib/server/google-calendar";

export async function POST(req: NextRequest) {
  try {
    const { uid } = await verifyFirebaseIdToken(
      req.headers.get("authorization")
    );
    const env = getServerEnvStatus();
    if (!env.configured) {
      return NextResponse.json(
        { error: "Server integration credentials not configured." },
        { status: 503 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      accountId?: string;
    };
    await disconnectGoogleIntegration(uid, body.accountId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not disconnect.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

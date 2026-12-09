import { NextRequest, NextResponse } from "next/server";
import { verifyFirebaseIdToken } from "@/lib/server/firebase-admin";
import { getGoogleStatus } from "@/lib/server/google-calendar";

export async function GET(req: NextRequest) {
  try {
    const { uid } = await verifyFirebaseIdToken(
      req.headers.get("authorization")
    );
    const status = await getGoogleStatus(uid);
    return NextResponse.json(status);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: 401 });
  }
}


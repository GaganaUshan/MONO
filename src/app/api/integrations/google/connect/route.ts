import { NextRequest, NextResponse } from "next/server";
import { signOAuthState } from "@/lib/server/crypto";
import { getServerEnvStatus } from "@/lib/server/env";
import { verifyFirebaseIdToken } from "@/lib/server/firebase-admin";
import { buildGoogleAuthUrl } from "@/lib/server/google-calendar";

export async function POST(req: NextRequest) {
  try {
    const { uid } = await verifyFirebaseIdToken(
      req.headers.get("authorization")
    );
    const origin = req.nextUrl.origin;
    const env = getServerEnvStatus(origin);
    if (!env.configured) {
      return NextResponse.json(
        {
          error:
            "Google OAuth & Firebase Admin credentials are not configured yet.",
          missingEnv: env.missingEnv,
        },
        { status: 503 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      spaceId?: string | null;
    };
    const spaceId =
      typeof body.spaceId === "string" && body.spaceId.trim()
        ? body.spaceId.trim()
        : null;

    const state = signOAuthState(uid, env.encryptionSecret, spaceId);
    const url = buildGoogleAuthUrl(state, origin);
    return NextResponse.json({ url });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unable to start OAuth.";
    return NextResponse.json({ error: message }, { status: 401 });
  }
}

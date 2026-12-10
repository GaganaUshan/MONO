import { NextRequest, NextResponse } from "next/server";
import { verifyOAuthState } from "@/lib/server/crypto";
import { getServerEnvStatus } from "@/lib/server/env";
import { exchangeCodeAndStoreIntegration } from "@/lib/server/google-calendar";

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const env = getServerEnvStatus(origin);
  const baseRedirect = `${env.appUrl}/overview?view=settings`;

  const errorParam = req.nextUrl.searchParams.get("error");
  if (errorParam) {
    return NextResponse.redirect(
      `${baseRedirect}&googleError=${encodeURIComponent(errorParam)}`
    );
  }

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");

  if (!code || !state || !env.configured) {
    return NextResponse.redirect(
      `${baseRedirect}&googleError=${encodeURIComponent("Missing OAuth callback parameters or server configuration.")}`
    );
  }

  try {
    const { uid, spaceId } = verifyOAuthState(state, env.encryptionSecret);
    await exchangeCodeAndStoreIntegration(uid, code, origin, spaceId);
    return NextResponse.redirect(`${baseRedirect}&google=connected`);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Google connection failed.";
    return NextResponse.redirect(
      `${baseRedirect}&googleError=${encodeURIComponent(message)}`
    );
  }
}

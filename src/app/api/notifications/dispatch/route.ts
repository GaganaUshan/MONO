import { NextRequest, NextResponse } from "next/server";
import { dispatchNotifications } from "@/lib/server/push";

function isAuthorizedCron(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}

async function handle(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const modeParam = req.nextUrl.searchParams.get("mode");
  const mode =
    modeParam === "reminders" || modeParam === "digest" ? modeParam : "all";

  try {
    const result = await dispatchNotifications(mode);
    return NextResponse.json({ ok: true, mode, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Dispatch failed." },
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

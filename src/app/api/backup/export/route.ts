import { NextRequest, NextResponse } from "next/server";
import {
  fsGetDoc,
  fsListCollection,
  verifyFirebaseIdToken,
} from "@/lib/server/firebase-admin";

export async function GET(req: NextRequest) {
  try {
    const { uid, email } = await verifyFirebaseIdToken(
      req.headers.get("authorization")
    );

    // Fetch strictly this user's own non-secret collections (never exports OAuth tokens)
    const [userDoc, spaces, tasks, notes, financeEntries] = await Promise.all([
      fsGetDoc<Record<string, unknown>>(`users/${uid}`),
      fsListCollection<Record<string, unknown>>(`users/${uid}/spaces`),
      fsListCollection<Record<string, unknown>>(`users/${uid}/tasks`),
      fsListCollection<Record<string, unknown>>(`users/${uid}/notes`),
      fsListCollection<Record<string, unknown>>(`users/${uid}/finance_entries`),
    ]);

    const backup = {
      app: "MONO — Your Life. One System.",
      version: 1,
      exportedAt: new Date().toISOString(),
      account: {
        uid,
        email: email || (typeof userDoc?.email === "string" ? userDoc.email : ""),
        displayName:
          typeof userDoc?.displayName === "string" ? userDoc.displayName : "",
      },
      preferences: userDoc?.preferences || {},
      counts: {
        spaces: spaces.length,
        tasks: tasks.length,
        notes: notes.length,
        financeEntries: financeEntries.length,
      },
      spaces,
      tasks,
      notes,
      financeEntries,
    };

    const today = new Date().toISOString().slice(0, 10);
    return new NextResponse(JSON.stringify(backup, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="mono-backup-${today}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Could not export MONO backup.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("authentication") || msg === "Unauthorized" ? 401 : 500 }
    );
  }
}

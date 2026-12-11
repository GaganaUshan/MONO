import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  fsCreateDoc,
  fsDeleteDoc,
  fsListCollection,
  fsPatchFields,
  verifyFirebaseIdToken,
} from "@/lib/server/firebase-admin";
import { Note, NoteFont, NoteVibe } from "@/types/mono";

const VIBE_ENUM = z.enum(["note", "poem", "journal", "quote", "idea"]);
const FONT_ENUM = z.enum(["sans", "serif", "mono"]);

const createSchema = z.object({
  title: z.string().max(200).default(""),
  content: z.string().max(20000).default(""),
  vibe: VIBE_ENUM.default("note"),
  font: FONT_ENUM.default("serif"),
  pinned: z.boolean().default(false),
});

const patchSchema = z.object({
  id: z.string().min(1),
  title: z.string().max(200).optional(),
  content: z.string().max(20000).optional(),
  vibe: VIBE_ENUM.optional(),
  font: FONT_ENUM.optional(),
  pinned: z.boolean().optional(),
});

async function requireUid(req: NextRequest): Promise<string> {
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) throw new Error("Unauthorized");
  const { uid } = await verifyFirebaseIdToken(token);
  return uid;
}

export async function GET(req: NextRequest) {
  try {
    const uid = await requireUid(req);
    const docs = await fsListCollection<Record<string, unknown>>(
      `users/${uid}/notes`
    );
    const notes: Note[] = docs
      .map((d) => ({
        id: d.id,
        title: typeof d.title === "string" ? d.title : "",
        content: typeof d.content === "string" ? d.content : "",
        vibe: (["note", "poem", "journal", "quote", "idea"].includes(
          String(d.vibe)
        )
          ? d.vibe
          : "note") as NoteVibe,
        font: (["sans", "serif", "mono"].includes(String(d.font))
          ? d.font
          : "serif") as NoteFont,
        pinned: Boolean(d.pinned),
        createdAt: typeof d.createdAt === "string" ? d.createdAt : "",
        updatedAt: typeof d.updatedAt === "string" ? d.updatedAt : "",
      }))
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) {
          return a.pinned ? -1 : 1;
        }
        return (b.updatedAt || b.createdAt || "").localeCompare(
          a.updatedAt || a.createdAt || ""
        );
      });

    return NextResponse.json({ notes });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load notes.";
    return NextResponse.json(
      { error: msg },
      { status: msg === "Unauthorized" ? 401 : 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const uid = await requireUid(req);
    const body = createSchema.parse(await req.json());
    const now = new Date().toISOString();
    const id = await fsCreateDoc(`users/${uid}/notes`, {
      title: body.title,
      content: body.content,
      vibe: body.vibe,
      font: body.font,
      pinned: body.pinned,
      createdAt: now,
      updatedAt: now,
    });
    const note: Note = {
      id,
      title: body.title,
      content: body.content,
      vibe: body.vibe,
      font: body.font,
      pinned: body.pinned,
      createdAt: now,
      updatedAt: now,
    };
    return NextResponse.json({ note });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to create note.";
    return NextResponse.json(
      { error: msg },
      { status: msg === "Unauthorized" ? 401 : 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const uid = await requireUid(req);
    const body = patchSchema.parse(await req.json());
    const now = new Date().toISOString();
    const fields: Record<string, unknown> = { updatedAt: now };
    if (body.title !== undefined) fields.title = body.title;
    if (body.content !== undefined) fields.content = body.content;
    if (body.vibe !== undefined) fields.vibe = body.vibe;
    if (body.font !== undefined) fields.font = body.font;
    if (body.pinned !== undefined) fields.pinned = body.pinned;

    await fsPatchFields(`users/${uid}/notes/${body.id}`, fields);
    return NextResponse.json({ ok: true, updatedAt: now });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update note.";
    return NextResponse.json(
      { error: msg },
      { status: msg === "Unauthorized" ? 401 : 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const uid = await requireUid(req);
    const id = req.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Missing note id." }, { status: 400 });
    }
    await fsDeleteDoc(`users/${uid}/notes/${id}`);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to delete note.";
    return NextResponse.json(
      { error: msg },
      { status: msg === "Unauthorized" ? 401 : 500 }
    );
  }
}

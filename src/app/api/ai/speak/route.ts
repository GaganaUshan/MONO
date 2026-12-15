import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyFirebaseIdToken } from "@/lib/server/firebase-admin";
import { synthesizeGeminiSpeech } from "@/lib/server/gemini-tts";

const speakSchema = z.object({
  text: z.string().trim().min(1).max(700),
  persona: z.enum(["girl", "boy", "neutral"]).default("girl"),
});

export async function POST(req: NextRequest) {
  try {
    await verifyFirebaseIdToken(req.headers.get("authorization"));
    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY not configured." },
        { status: 503 }
      );
    }

    const { text, persona } = speakSchema.parse(await req.json());
    const tts = await synthesizeGeminiSpeech({
      apiKey,
      text,
      persona,
      timeoutMs: 6000,
    });

    if (!tts) {
      return NextResponse.json(
        { error: "TTS unavailable", fallback: true },
        { status: 502 }
      );
    }

    return new NextResponse(new Uint8Array(tts.wavBuffer), {
      status: 200,
      headers: {
        "Content-Type": tts.mimeType,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Voice synthesis failed.";
    const status =
      msg.includes("authentication") || msg.includes("session") ? 401 : 500;
    return NextResponse.json({ error: msg, fallback: true }, { status });
  }
}

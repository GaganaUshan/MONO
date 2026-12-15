import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyFirebaseIdToken } from "@/lib/server/firebase-admin";
import { synthesizeElevenLabsSpeech } from "@/lib/server/elevenlabs-tts";
import { synthesizeGeminiSpeech } from "@/lib/server/gemini-tts";

const speakSchema = z.object({
  text: z.string().trim().min(1).max(700),
  persona: z.enum(["girl", "boy", "neutral"]).default("girl"),
});

export async function POST(req: NextRequest) {
  try {
    await verifyFirebaseIdToken(req.headers.get("authorization"));
    const elevenKey = (process.env.ELEVENLABS_API_KEY || "").trim();
    const geminiKey = (process.env.GEMINI_API_KEY || "").trim();

    if (!elevenKey && !geminiKey) {
      return NextResponse.json(
        { error: "No TTS provider configured." },
        { status: 503 }
      );
    }

    const { text, persona } = speakSchema.parse(await req.json());

    // 1. Primary: ElevenLabs Flash v2.5 (~200-350ms, 100% locked voice consistency)
    if (elevenKey) {
      const el = await synthesizeElevenLabsSpeech({
        apiKey: elevenKey,
        text,
        persona,
        timeoutMs: 5500,
      });
      if (el) {
        return new NextResponse(new Uint8Array(el.audioBuffer), {
          status: 200,
          headers: {
            "Content-Type": el.mimeType,
            "Cache-Control": "no-store",
            "X-TTS-Provider": "elevenlabs",
          },
        });
      }
    }

    // 2. Graceful fallback: Gemini Neural TTS (if ElevenLabs quota is exhausted or unreachable)
    if (geminiKey) {
      const tts = await synthesizeGeminiSpeech({
        apiKey: geminiKey,
        text,
        persona,
        timeoutMs: 6000,
      });
      if (tts) {
        return new NextResponse(new Uint8Array(tts.wavBuffer), {
          status: 200,
          headers: {
            "Content-Type": tts.mimeType,
            "Cache-Control": "no-store",
            "X-TTS-Provider": "gemini",
          },
        });
      }
    }

    return NextResponse.json(
      { error: "TTS unavailable", fallback: true },
      { status: 502 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Voice synthesis failed.";
    const status =
      msg.includes("authentication") || msg.includes("session") ? 401 : 500;
    return NextResponse.json({ error: msg, fallback: true }, { status });
  }
}

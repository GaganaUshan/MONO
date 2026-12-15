import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyFirebaseIdToken } from "@/lib/server/firebase-admin";

const speakSchema = z.object({
  text: z.string().trim().min(1).max(700),
  persona: z.enum(["girl", "boy", "neutral"]).default("girl"),
});

// Map each MONO persona to a youthful, expressive Gemini Neural TTS voice
const VOICE_BY_PERSONA: Record<"girl" | "boy" | "neutral", string> = {
  girl: "Leda",
  boy: "Fenrir",
  neutral: "Zephyr",
};

/** Wrap raw 24kHz 16-bit mono PCM bytes into a standard WAV buffer */
function pcm16ToWav(pcm: Buffer, sampleRate = 24000, channels = 1): Buffer {
  const byteRate = sampleRate * channels * 2;
  const blockAlign = channels * 2;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34); // bits per sample
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}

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
    const voiceName = VOICE_BY_PERSONA[persona];
    const toneHint =
      persona === "girl"
        ? "Speak in a youthful, warm, friendly, lightly playful and charming young woman's voice with natural human intonation:"
        : persona === "boy"
          ? "Speak in a smooth, confident, warm, youthful and charismatic young man's voice with natural human intonation:"
          : "Speak calmly, warmly, and naturally:";

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${toneHint} ${text}` }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName,
                },
              },
            },
          },
        }),
      }
    );

    if (!res.ok) {
      return NextResponse.json(
        { error: `TTS unavailable (${res.status})`, fallback: true },
        { status: 502 }
      );
    }

    const json = (await res.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            inlineData?: { mimeType?: string; data?: string };
          }>;
        };
      }>;
    };

    const inline = json.candidates?.[0]?.content?.parts?.find(
      (p) => p.inlineData?.data
    )?.inlineData;

    if (!inline?.data) {
      return NextResponse.json(
        { error: "No audio returned.", fallback: true },
        { status: 502 }
      );
    }

    const rawBytes = Buffer.from(inline.data, "base64");
    const mime = (inline.mimeType || "").toLowerCase();

    // Gemini TTS typically returns audio/L16;rate=24000 (raw PCM) -> wrap in WAV for universal playback
    const isPcm = mime.includes("l16") || mime.includes("pcm") || !mime.includes("wav");
    const audioOut = isPcm ? pcm16ToWav(rawBytes, 24000, 1) : rawBytes;
    const outMime = isPcm ? "audio/wav" : inline.mimeType || "audio/wav";

    return new NextResponse(new Uint8Array(audioOut), {
      status: 200,
      headers: {
        "Content-Type": outMime,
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

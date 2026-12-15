const VOICE_BY_PERSONA: Record<"girl" | "boy" | "neutral", string> = {
  girl: "Leda",
  boy: "Fenrir",
  neutral: "Zephyr",
};

function pcm16ToWav(pcm: Buffer, sampleRate = 24000, channels = 1): Buffer {
  const byteRate = sampleRate * channels * 2;
  const blockAlign = channels * 2;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}

export async function synthesizeGeminiSpeech(params: {
  apiKey: string;
  text: string;
  persona: "girl" | "boy" | "neutral";
  timeoutMs?: number;
}): Promise<{ wavBuffer: Buffer; mimeType: string } | null> {
  const { apiKey, text, persona, timeoutMs = 9500 } = params;
  const voiceName = VOICE_BY_PERSONA[persona];
  const toneHint =
    persona === "girl"
      ? "Read aloud in a consistent, sweet, youthful young woman's voice:"
      : persona === "boy"
        ? "Read aloud in a consistent, smooth, warm young man's voice:"
        : "Read aloud in a consistent, calm, natural voice:";

  const runOnce = async (): Promise<{ wavBuffer: Buffer; mimeType: string } | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: `${toneHint} "${text}"` }] }],
            generationConfig: {
              temperature: 0.25,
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

      if (!res.ok) return null;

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
      if (!inline?.data) return null;

      const rawBytes = Buffer.from(inline.data, "base64");
      const mime = (inline.mimeType || "").toLowerCase();
      const isPcm = mime.includes("l16") || mime.includes("pcm") || !mime.includes("wav");
      return {
        wavBuffer: isPcm ? pcm16ToWav(rawBytes, 24000, 1) : rawBytes,
        mimeType: isPcm ? "audio/wav" : inline.mimeType || "audio/wav",
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const first = await runOnce();
  if (first) return first;
  // Single quick retry on transient Gemini TTS hiccup so voice stays consistent
  return runOnce();
}

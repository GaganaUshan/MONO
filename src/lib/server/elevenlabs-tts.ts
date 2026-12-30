export type VoicePersona = "girl" | "boy" | "neutral";

// Mino's single signature ElevenLabs voice:
// Jessica — youthful, energetic, warm, understanding, and loving young woman
const MINO_VOICE_ID = "cgSgspJ2msm6clMCkdW9";

const MINO_VOICE_SETTINGS = {
  stability: 0.5,
  similarity_boost: 0.84,
  style: 0.3,
  use_speaker_boost: true,
};

let elevenCooldownUntil = 0;

export async function synthesizeElevenLabsSpeech(params: {
  apiKey: string;
  text: string;
  persona?: VoicePersona;
  timeoutMs?: number;
}): Promise<{ audioBuffer: Buffer; mimeType: string } | null> {
  const { apiKey, text, timeoutMs = 5500 } = params;
  if (!apiKey || Date.now() < elevenCooldownUntil) return null;
  const voiceId = MINO_VOICE_ID;
  const voiceSettings = MINO_VOICE_SETTINGS;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_64&optimize_streaming_latency=3`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        signal: controller.signal,
        body: JSON.stringify({
          text,
          model_id: "eleven_flash_v2_5",
          voice_settings: voiceSettings,
        }),
      }
    );

    if (!res.ok) {
      if (res.status === 401 || res.status === 402 || res.status === 429) {
        // Skip ElevenLabs for 15 minutes when monthly free quota is exhausted
        elevenCooldownUntil = Date.now() + 15 * 60 * 1000;
      }
      return null;
    }

    const arrayBuf = await res.arrayBuffer();
    if (!arrayBuf || arrayBuf.byteLength < 128) return null;

    return {
      audioBuffer: Buffer.from(arrayBuf),
      mimeType: "audio/mpeg",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

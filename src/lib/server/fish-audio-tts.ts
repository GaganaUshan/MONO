// Fish Audio TTS for Mino's signature voice:
// "MEGAN SKIENDEL" (bright, energetic, confident young female voice)
const MINO_FISH_VOICE_ID = "fb43143e46f44cc6ad7d06230215bab6";
const MINO_FISH_MODEL = "s2.1-pro-free";

let fishCooldownUntil = 0;

export async function synthesizeFishAudioSpeech(params: {
  apiKey: string;
  text: string;
  timeoutMs?: number;
}): Promise<{ audioBuffer: Buffer; mimeType: string } | null> {
  const { apiKey, text, timeoutMs = 5500 } = params;
  if (!apiKey || Date.now() < fishCooldownUntil) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch("https://api.fish.audio/v1/tts", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        model: MINO_FISH_MODEL,
      },
      signal: controller.signal,
      body: JSON.stringify({
        text,
        reference_id: MINO_FISH_VOICE_ID,
        format: "mp3",
        mp3_bitrate: 64,
        latency: "balanced",
        temperature: 0.65,
        top_p: 0.75,
      }),
    });

    if (!res.ok) {
      if (res.status === 401 || res.status === 402 || res.status === 429) {
        // Brief cooldown on auth/quota error so fallback is instant
        fishCooldownUntil = Date.now() + 5 * 60 * 1000;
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

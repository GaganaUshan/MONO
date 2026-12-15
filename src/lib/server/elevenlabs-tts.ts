export type VoicePersona = "girl" | "boy" | "neutral";

// Verified ElevenLabs premade voices tuned for Mino:
// - girl: Jessica (youthful, bright, warm, lightly playful young woman)
// - boy: Liam (youthful, smooth, warm, charismatic young man)
// - neutral: Sarah (calm, soft, natural voice)
const VOICE_BY_PERSONA: Record<VoicePersona, string> = {
  girl: "cgSgspJ2msm6clMCkdW9",
  boy: "TX3LPaxmHKxFdv7VOQHJ",
  neutral: "EXAVITQu4vr4xnSDxMaL",
};

const SETTINGS_BY_PERSONA: Record<
  VoicePersona,
  {
    stability: number;
    similarity_boost: number;
    style: number;
    use_speaker_boost: boolean;
  }
> = {
  girl: {
    stability: 0.52,
    similarity_boost: 0.82,
    style: 0.28,
    use_speaker_boost: true,
  },
  boy: {
    stability: 0.58,
    similarity_boost: 0.82,
    style: 0.22,
    use_speaker_boost: true,
  },
  neutral: {
    stability: 0.65,
    similarity_boost: 0.78,
    style: 0.1,
    use_speaker_boost: true,
  },
};

export async function synthesizeElevenLabsSpeech(params: {
  apiKey: string;
  text: string;
  persona: VoicePersona;
  timeoutMs?: number;
}): Promise<{ audioBuffer: Buffer; mimeType: string } | null> {
  const { apiKey, text, persona, timeoutMs = 5500 } = params;
  const voiceId = VOICE_BY_PERSONA[persona];
  const voiceSettings = SETTINGS_BY_PERSONA[persona];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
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

    if (!res.ok) return null;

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

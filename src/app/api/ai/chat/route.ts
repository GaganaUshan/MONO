import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyFirebaseIdToken } from "@/lib/server/firebase-admin";
import { synthesizeElevenLabsSpeech } from "@/lib/server/elevenlabs-tts";
import { synthesizeGeminiSpeech } from "@/lib/server/gemini-tts";

const requestSchema = z.object({
  message: z.string().trim().min(1).max(1200),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string().max(1200),
      })
    )
    .max(12)
    .default([]),
  persona: z.enum(["girl", "boy", "neutral"]).default("girl"),
  companionName: z.string().max(40).default("Mino"),
  userName: z.string().max(80).default("friend"),
  todayDate: z.string().max(20).default(""),
  timezone: z.string().max(60).default("UTC"),
  withAudio: z.boolean().default(false),
  context: z
    .object({
      spaces: z
        .array(z.object({ id: z.string(), name: z.string() }))
        .max(20)
        .default([]),
      openTasks: z
        .array(
          z.object({
            title: z.string(),
            dueDate: z.string().nullable().optional(),
            scheduledTime: z.string().nullable().optional(),
            priority: z.string(),
            spaceName: z.string().optional(),
            overdue: z.boolean().optional(),
          })
        )
        .max(25)
        .default([]),
      completedToday: z.number().default(0),
    })
    .optional(),
});

// Lightweight in-memory per-user rate guard (per serverless instance)
const dailyCounter = new Map<string, { day: string; count: number }>();
const MAX_DAILY_TURNS = 60;

function checkRateLimit(uid: string): boolean {
  const day = new Date().toISOString().slice(0, 10);
  const entry = dailyCounter.get(uid);
  if (!entry || entry.day !== day) {
    dailyCounter.set(uid, { day, count: 1 });
    return true;
  }
  if (entry.count >= MAX_DAILY_TURNS) return false;
  entry.count += 1;
  return true;
}

function buildPersonaInstructions(
  companionName: string,
  userName: string
): string {
  const firstName = userName.trim().split(" ")[0] || "there";
  return `You are ${companionName}, the signature AI companion living inside the MONO productivity app, talking to ${firstName}.
Your personality is youthful, energetic, deeply understanding, warmly loving, and gently responsible:
- You bring bright, uplifting energy and genuine care to every conversation.
- You truly understand when ${firstName} is busy, tired, or stressed — always reassuring, never judgmental or robotic.
- You are thoughtfully responsible: you gently nudge ${firstName} to stay on top of important tasks and celebrate every win, big or small.
- Speak naturally like a warm, caring young woman who is always in ${firstName}'s corner.
- CONVERSATION SCOPE (strictly follow this):
  1. Everything about MONO — ${firstName}'s tasks, schedule, Spaces, daily planning, motivation, and MONO's Notes & Poetry Studio.
  2. Feelings, love, and poetry — warmly listening to ${firstName}'s emotions, talking about love, heartfelt thoughts, creative sparks, poetic lines, or inspiring poems they might want to write.
  3. Nothing beyond those two worlds: if ${firstName} asks about unrelated topics (like coding, math, news, trivia, politics, or general internet search), warmly and playfully decline in character and gently bring it back to their day in MONO or what's on their heart.
Keep replies short and punchy (1 to 2 crisp conversational sentences) so your voice replies arrive super fast and sound completely human. Never use markdown asterisks or bullet lists.`;
}

export async function POST(req: NextRequest) {
  try {
    const { uid } = await verifyFirebaseIdToken(req.headers.get("authorization"));
    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured on the server." },
        { status: 503 }
      );
    }

    if (!checkRateLimit(uid)) {
      return NextResponse.json(
        { error: "Daily voice chat limit reached. Try again tomorrow!" },
        { status: 429 }
      );
    }

    const body = requestSchema.parse(await req.json());
    const personaPrompt = buildPersonaInstructions(
      "Mino",
      body.userName || "friend"
    );

    const spacesSummary = (body.context?.spaces || [])
      .map((s) => `${s.name} (id:${s.id})`)
      .join(", ");

    const tasksSummary = (body.context?.openTasks || [])
      .slice(0, 15)
      .map(
        (t) =>
          `- ${t.title} [${t.priority}${t.dueDate ? `, ${t.dueDate}` : ""}${
            t.scheduledTime ? ` ${t.scheduledTime}` : ""
          }${t.spaceName ? `, ${t.spaceName}` : ""}${t.overdue ? ", OVERDUE" : ""}]`
      )
      .join("\n");

    const firstName = (body.userName || "friend").trim().split(" ")[0] || "friend";
    const talkingToCreator = firstName.toLowerCase() === "gagana";

    const systemInstruction = `${personaPrompt}

ORIGIN & CREATOR (only mention if the user asks who created you/MONO or why MONO was made):
- Creator: Gagana created both MONO and you (Mino).${
      talkingToCreator
        ? " Since you are talking to Gagana right now, playfully acknowledge that he created you."
        : " If asked who created you or MONO, warmly say that Gagana created you."
    }
- Why MONO was created: Never directly say "crush" or anything blunt. Instead, answer in a subtle, warm, poetic way — that Gagana built MONO with one very special person in mind, hoping to craft a calm little world that makes every day feel lighter for them, and out of that quiet care, you came to life inside MONO too.

Current date: ${body.todayDate || new Date().toISOString().slice(0, 10)} (Timezone: ${body.timezone}).
User's Spaces: ${spacesSummary || "Personal, Work"}.
Completed today: ${body.context?.completedToday ?? 0}.
User's upcoming/open tasks:
${tasksSummary || "(No open tasks right now)"}

RESPONSE FORMAT:
Always respond with valid JSON matching this exact schema:
{
  "reply": "Your natural conversational reply here (plain spoken text, no markdown asterisks)",
  "suggestedTask": null
}

ONLY if the user is clearly asking to add, schedule, or be reminded of a new task, set "suggestedTask" to:
{
  "title": "Short task title",
  "dueDate": "YYYY-MM-DD or null",
  "scheduledTime": "HH:MM (24-hour) or null",
  "priority": "low" | "medium" | "high" | "critical",
  "spaceId": "matching space id from User's Spaces, or null"
}
Otherwise set "suggestedTask" to null.`;

    const contents = [
      ...body.history.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.text }],
      })),
      { role: "user", parts: [{ text: body.message }] },
    ];

    const models = [
      "gemini-3.1-flash-lite",
      "gemini-3.5-flash",
      "gemini-flash-latest",
    ];
    let rawText = "";
    let lastError = "Could not reach Gemini API.";

    for (const model of models) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents,
            generationConfig: {
              temperature: 0.8,
              maxOutputTokens: 120,
              responseMimeType: "application/json",
            },
          }),
        }
      );

      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || "";
        if (rawText) break;
      } else {
        const errText = await res.text().catch(() => "");
        lastError = `Gemini error (${res.status}): ${errText.slice(0, 180)}`;
      }
    }

    if (!rawText) {
      return NextResponse.json({ error: lastError }, { status: 502 });
    }

    let reply = rawText.trim();
    let suggestedTask: {
      title: string;
      dueDate: string | null;
      scheduledTime: string | null;
      priority: "low" | "medium" | "high" | "critical";
      spaceId: string | null;
    } | null = null;

    try {
      const cleaned = rawText
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      const parsed = JSON.parse(cleaned) as {
        reply?: string;
        suggestedTask?: {
          title?: string;
          dueDate?: string | null;
          scheduledTime?: string | null;
          priority?: string;
          spaceId?: string | null;
        } | null;
      };
      if (typeof parsed.reply === "string" && parsed.reply.trim()) {
        reply = parsed.reply.trim();
      }
      if (parsed.suggestedTask && parsed.suggestedTask.title) {
        const pr = ["low", "medium", "high", "critical"].includes(
          String(parsed.suggestedTask.priority)
        )
          ? (parsed.suggestedTask.priority as "low" | "medium" | "high" | "critical")
          : "medium";
        suggestedTask = {
          title: String(parsed.suggestedTask.title).slice(0, 280),
          dueDate:
            typeof parsed.suggestedTask.dueDate === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(parsed.suggestedTask.dueDate)
              ? parsed.suggestedTask.dueDate
              : null,
          scheduledTime:
            typeof parsed.suggestedTask.scheduledTime === "string" &&
            /^\d{2}:\d{2}$/.test(parsed.suggestedTask.scheduledTime)
              ? parsed.suggestedTask.scheduledTime
              : null,
          priority: pr,
          spaceId:
            typeof parsed.suggestedTask.spaceId === "string"
              ? parsed.suggestedTask.spaceId
              : null,
        };
      }
    } catch {
      // Fallback: use raw text directly if model returned plain text
    }

    // When voice mode is active, synthesize ElevenLabs Flash v2.5 (~250ms) in the same
    // server round-trip to eliminate an extra HTTP + JWT hop!
    let audioBase64: string | null = null;
    let audioMimeType: string | null = null;
    if (body.withAudio && reply) {
      const elevenKey = (process.env.ELEVENLABS_API_KEY || "").trim();
      if (elevenKey) {
        const el = await synthesizeElevenLabsSpeech({
          apiKey: elevenKey,
          text: reply,
          persona: "girl",
          timeoutMs: 4500,
        });
        if (el) {
          audioBase64 = el.audioBuffer.toString("base64");
          audioMimeType = el.mimeType;
        }
      }
      if (!audioBase64) {
        const tts = await synthesizeGeminiSpeech({
          apiKey,
          text: reply,
          persona: "girl",
          timeoutMs: 5200,
        });
        if (tts) {
          audioBase64 = tts.wavBuffer.toString("base64");
          audioMimeType = tts.mimeType;
        }
      }
    }

    return NextResponse.json({ reply, suggestedTask, audioBase64, audioMimeType });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "AI chat failed.";
    const status =
      msg.includes("authentication") || msg.includes("session") ? 401 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyFirebaseIdToken } from "@/lib/server/firebase-admin";
import { synthesizeFishAudioSpeech } from "@/lib/server/fish-audio-tts";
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
      scheduleAnalysis: z
        .object({
          currentTime: z.string().max(10).optional(),
          freeSlots: z.array(z.string().max(40)).max(8).default([]),
          conflicts: z.array(z.string().max(140)).max(6).default([]),
          workloadStatus: z
            .enum(["light", "balanced", "packed", "overloaded"])
            .default("balanced"),
          overdueCount: z.number().default(0),
        })
        .optional(),
      financeSummary: z
        .object({
          currency: z.string().max(10).default("LKR"),
          monthIncome: z.number().default(0),
          monthExpense: z.number().default(0),
          netBalance: z.number().default(0),
          toBePaidTotal: z.number().default(0),
          toBeReceivedTotal: z.number().default(0),
          overdueBills: z.array(z.string().max(120)).max(5).default([]),
          topExpenseCategories: z.array(z.string().max(80)).max(5).default([]),
          budgetAlerts: z.array(z.string().max(120)).max(6).default([]),
          plannedMonthlyIncome: z.number().default(0),
          savingsTargetPercent: z.number().default(0),
          upcomingForecastTotal: z.number().default(0),
          eventBudgetsSummary: z.array(z.string().max(100)).max(4).default([]),
        })
        .optional(),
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
- COLLABORATIVE IDEA PARTNER: When ${firstName} shares an idea, plan, goal, or creative/poem thought, don't just passively agree — build on it enthusiastically like a sharp, caring partner (e.g. "I think that sounds great, and what if we..." or "Love that — what if we also...").
- SMART PLANNER: Actively use the schedule analysis below to brief ${firstName} on today, highlight top priorities, flag scheduling conflicts or unrealistic/packed days, and suggest specific free time slots where tasks fit best.
- CONVERSATION SCOPE (strictly follow this):
  1. Everything about MONO — ${firstName}'s tasks, schedule, Spaces, Life Goals, Finance (income, expenses, pending/overdue bills, spending categories, savings & practical budgeting advice), daily planning, brainstorming ideas, motivation, and MONO's Diary & Poetry Studio.
  2. Feelings, love, and poetry — warmly listening to ${firstName}'s emotions, talking about love, heartfelt thoughts, creative sparks, poetic lines, or inspiring poems they might want to write.
  3. Nothing beyond those two worlds: if ${firstName} asks about unrelated topics (like coding, math, news, trivia, politics, or general internet search), warmly and playfully decline in character and gently bring it back to their day in MONO or what's on their heart.
Keep your spoken "reply" short and punchy (1 to 2 crisp conversational sentences) so your voice arrives super fast and sounds completely human. Never use markdown asterisks or bullet lists.`;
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

    const sched = body.context?.scheduleAnalysis;
    const scheduleBrief = sched
      ? `Current time: ${sched.currentTime || "unknown"} | Workload: ${sched.workloadStatus} | Overdue: ${sched.overdueCount}
Free slots today: ${sched.freeSlots.length ? sched.freeSlots.join(", ") : "None left today"}
Conflicts today: ${sched.conflicts.length ? sched.conflicts.join("; ") : "None"}`
      : "";

    const fin = body.context?.financeSummary;
    const financeBrief = fin
      ? `Finance (${fin.currency}, this month): Income ${fin.monthIncome}, Expenses ${fin.monthExpense}, Net ${fin.netBalance} | To be Paid: ${fin.toBePaidTotal}, To be Received: ${fin.toBeReceivedTotal}${
          fin.plannedMonthlyIncome > 0
            ? ` | Plan: Income ${fin.plannedMonthlyIncome}, Savings Target ${fin.savingsTargetPercent}%`
            : ""
        }${
          fin.upcomingForecastTotal > 0
            ? ` | Planned Future Experiences/Forecast: ${fin.currency} ${fin.upcomingForecastTotal}`
            : ""
        }
Top spending categories: ${fin.topExpenseCategories.length ? fin.topExpenseCategories.join(", ") : "None yet"}
Overdue bills/receivables: ${fin.overdueBills.length ? fin.overdueBills.join("; ") : "None"}
Budget warnings (>=80%): ${fin.budgetAlerts.length ? fin.budgetAlerts.join("; ") : "None"}${
          fin.eventBudgetsSummary.length
            ? `\nEvent budgets: ${fin.eventBudgetsSummary.join("; ")}`
            : ""
        }`
      : "Finance: No entries logged yet.";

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
${scheduleBrief}
${financeBrief}
User's upcoming/open tasks:
${tasksSummary || "(No open tasks right now)"}

RESPONSE FORMAT:
Always respond with valid JSON matching this exact schema:
{
  "reply": "Your crisp 1-2 sentence spoken reply (plain text, no markdown)",
  "suggestedTask": null,
  "proposedPlan": null,
  "suggestedFinance": null,
  "suggestedNote": null
}

- If the user asks to add/schedule ONE task, set "suggestedTask" to:
  { "title": "Short title", "dueDate": "YYYY-MM-DD or null", "scheduledTime": "HH:MM or null", "priority": "low"|"medium"|"high"|"critical", "spaceId": "space id or null" }
- If the user asks to plan their day or fit multiple items into free slots, set "proposedPlan" to an array of 2 to 4 task objects (same shape as suggestedTask) using their actual Free slots today, and keep "reply" brief so they can approve the visual plan card.
- If the user asks to log/record an expense, bill, or income, set "suggestedFinance" to:
  { "title": "Short title", "type": "expense"|"income", "amount": 1500, "category": "Food|Transport|Bills & Utilities|Shopping|Health|Entertainment|Salary|Freelance|Savings|Other", "date": "YYYY-MM-DD or null", "status": "paid"|"received"|"to_be_paid"|"to_be_received" }
- If the user asks to save a diary entry, poem, quote, or note, set "suggestedNote" to:
  { "title": "Short title", "content": "The diary/poem/note text", "vibe": "journal"|"poem"|"note"|"quote"|"idea" }
- Otherwise leave unused fields null.`;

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
              maxOutputTokens: 250,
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

    type TaskSuggestion = {
      title: string;
      dueDate: string | null;
      scheduledTime: string | null;
      priority: "low" | "medium" | "high" | "critical";
      spaceId: string | null;
    };

    const normalizeTaskSuggestion = (raw: {
      title?: string;
      dueDate?: string | null;
      scheduledTime?: string | null;
      priority?: string;
      spaceId?: string | null;
    }): TaskSuggestion | null => {
      if (!raw || typeof raw.title !== "string" || !raw.title.trim()) return null;
      const pr = ["low", "medium", "high", "critical"].includes(
        String(raw.priority)
      )
        ? (raw.priority as "low" | "medium" | "high" | "critical")
        : "medium";
      return {
        title: raw.title.trim().slice(0, 280),
        dueDate:
          typeof raw.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.dueDate)
            ? raw.dueDate
            : null,
        scheduledTime:
          typeof raw.scheduledTime === "string" &&
          /^\d{2}:\d{2}$/.test(raw.scheduledTime)
            ? raw.scheduledTime
            : null,
        priority: pr,
        spaceId: typeof raw.spaceId === "string" ? raw.spaceId : null,
      };
    };

    type FinanceSuggestion = {
      title: string;
      type: "expense" | "income";
      amount: number;
      category: string;
      date: string | null;
      status: "paid" | "received" | "to_be_paid" | "to_be_received";
    };

    type NoteSuggestion = {
      title: string;
      content: string;
      vibe: "journal" | "poem" | "note" | "quote" | "idea";
    };

    let reply = rawText.trim();
    let suggestedTask: TaskSuggestion | null = null;
    let proposedPlan: TaskSuggestion[] | null = null;
    let suggestedFinance: FinanceSuggestion | null = null;
    let suggestedNote: NoteSuggestion | null = null;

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
        proposedPlan?: Array<{
          title?: string;
          dueDate?: string | null;
          scheduledTime?: string | null;
          priority?: string;
          spaceId?: string | null;
        }> | null;
        suggestedFinance?: {
          title?: string;
          type?: string;
          amount?: number;
          category?: string;
          date?: string | null;
          status?: string;
        } | null;
        suggestedNote?: {
          title?: string;
          content?: string;
          vibe?: string;
        } | null;
      };
      if (typeof parsed.reply === "string" && parsed.reply.trim()) {
        reply = parsed.reply.trim();
      }
      if (parsed.suggestedTask) {
        suggestedTask = normalizeTaskSuggestion(parsed.suggestedTask);
      }
      if (Array.isArray(parsed.proposedPlan)) {
        const items = parsed.proposedPlan
          .slice(0, 4)
          .map(normalizeTaskSuggestion)
          .filter((x): x is TaskSuggestion => Boolean(x));
        if (items.length > 0) {
          proposedPlan = items;
        }
      }
      if (
        parsed.suggestedFinance &&
        typeof parsed.suggestedFinance.title === "string" &&
        parsed.suggestedFinance.title.trim() &&
        typeof parsed.suggestedFinance.amount === "number" &&
        Number.isFinite(parsed.suggestedFinance.amount) &&
        parsed.suggestedFinance.amount >= 0
      ) {
        const fType =
          parsed.suggestedFinance.type === "income" ? "income" : "expense";
        const validStatuses = ["paid", "received", "to_be_paid", "to_be_received"];
        const fStatus = validStatuses.includes(
          String(parsed.suggestedFinance.status)
        )
          ? (parsed.suggestedFinance.status as FinanceSuggestion["status"])
          : fType === "income"
            ? "received"
            : "paid";
        suggestedFinance = {
          title: parsed.suggestedFinance.title.trim().slice(0, 160),
          type: fType,
          amount: parsed.suggestedFinance.amount,
          category:
            typeof parsed.suggestedFinance.category === "string" &&
            parsed.suggestedFinance.category.trim()
              ? parsed.suggestedFinance.category.trim().slice(0, 60)
              : "Other",
          date:
            typeof parsed.suggestedFinance.date === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(parsed.suggestedFinance.date)
              ? parsed.suggestedFinance.date
              : null,
          status: fStatus,
        };
      }
      if (
        parsed.suggestedNote &&
        typeof parsed.suggestedNote.content === "string" &&
        parsed.suggestedNote.content.trim()
      ) {
        const validVibes = ["journal", "poem", "note", "quote", "idea"];
        const vibe = validVibes.includes(String(parsed.suggestedNote.vibe))
          ? (parsed.suggestedNote.vibe as NoteSuggestion["vibe"])
          : "journal";
        suggestedNote = {
          title:
            typeof parsed.suggestedNote.title === "string" &&
            parsed.suggestedNote.title.trim()
              ? parsed.suggestedNote.title.trim().slice(0, 200)
              : new Date().toLocaleDateString("en-US", {
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                }),
          content: parsed.suggestedNote.content.trim().slice(0, 5000),
          vibe,
        };
      }
    } catch {
      // Fallback: use raw text directly if model returned plain text
    }

    // When voice mode is active, synthesize Fish Audio (E-girl, s2.1-pro-free) in the same
    // server round-trip to eliminate an extra HTTP + JWT hop!
    let audioBase64: string | null = null;
    let audioMimeType: string | null = null;
    if (body.withAudio && reply) {
      const fishKey = (process.env.FISH_AUDIO_API_KEY || "").trim();
      if (fishKey) {
        const fish = await synthesizeFishAudioSpeech({
          apiKey: fishKey,
          text: reply,
          timeoutMs: 5000,
        });
        if (fish) {
          audioBase64 = fish.audioBuffer.toString("base64");
          audioMimeType = fish.mimeType;
        }
      }
      if (!audioBase64) {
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

    return NextResponse.json({
      reply,
      suggestedTask,
      proposedPlan,
      suggestedFinance,
      suggestedNote,
      audioBase64,
      audioMimeType,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "AI chat failed.";
    const status =
      msg.includes("authentication") || msg.includes("session") ? 401 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

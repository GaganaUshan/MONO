"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type User } from "firebase/auth";
import {
  Check,
  Mic,
  MicOff,
  Plus,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { isTaskOverdue, todayKey } from "@/lib/date-utils";
import { Space, Task, TaskPriority, UserPreferences } from "@/types/mono";

interface SuggestedTask {
  title: string;
  dueDate: string | null;
  scheduledTime: string | null;
  priority: TaskPriority;
  spaceId: string | null;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  suggestedTask?: SuggestedTask | null;
  taskAdded?: boolean;
}

interface VoiceCompanionProps {
  user: User;
  preferences: UserPreferences;
  tasks: Task[];
  spaces: Space[];
  defaultSpaceId: string;
  onAddTask: (payload: {
    title: string;
    spaceId: string;
    priority: TaskPriority;
    dueDate: string | null;
    scheduledTime?: string | null;
  }) => Promise<void>;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
}

const DEFAULT_NAMES: Record<"girl" | "boy" | "neutral", string> = {
  girl: "Mina",
  boy: "Leo",
  neutral: "Mono",
};

const QUICK_PROMPTS = [
  "What's left for today?",
  "Help me plan my day",
  "Cheer me on!",
  "Give me a poem title idea",
];

// Minimal Web Speech API typings for cross-browser TS safety
interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as
    | (new () => BrowserSpeechRecognition)
    | null;
}

function speakWithBrowserFallback(
  text: string,
  persona: "girl" | "boy" | "neutral",
  onEnd: () => void
) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onEnd();
    return;
  }
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  const voices = window.speechSynthesis.getVoices();
  const enVoices = voices.filter((v) => v.lang.toLowerCase().startsWith("en"));

  if (persona === "girl") {
    const preferred = enVoices.find((v) =>
      /samantha|zira|aria|jenny|google us english|victoria|karen|female/i.test(
        v.name
      )
    );
    if (preferred) utter.voice = preferred;
    utter.pitch = 1.12;
    utter.rate = 1.02;
  } else if (persona === "boy") {
    const preferred = enVoices.find((v) =>
      /david|guy|daniel|alex|google uk english male|mark|male/i.test(v.name)
    );
    if (preferred) utter.voice = preferred;
    utter.pitch = 0.92;
    utter.rate = 1.0;
  } else {
    utter.pitch = 1.0;
    utter.rate = 1.0;
  }

  utter.onend = onEnd;
  utter.onerror = onEnd;
  window.speechSynthesis.speak(utter);
}

export function VoiceCompanion({
  user,
  preferences,
  tasks,
  spaces,
  defaultSpaceId,
  onAddTask,
  onUpdatePreferences,
}: VoiceCompanionProps) {
  const persona = preferences.aiCompanionVoice || "girl";
  const companionName =
    preferences.aiCompanionName?.trim() || DEFAULT_NAMES[persona];
  const autoSpeak = preferences.aiAutoSpeak !== false;

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [thinking, setThinking] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [speechSupported, setSpeechSupported] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSpeechSupported(Boolean(getSpeechRecognitionCtor()));
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, thinking, open]);

  const stopSpeaking = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
  }, []);

  useEffect(() => {
    return () => {
      stopSpeaking();
      recognitionRef.current?.stop();
    };
  }, [stopSpeaking]);

  const speakText = useCallback(
    async (msgId: string, text: string) => {
      stopSpeaking();
      setSpeakingId(msgId);
      try {
        const token = await user.getIdToken();
        const res = await fetch("/api/ai/speak", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ text, persona }),
        });

        if (!res.ok) {
          speakWithBrowserFallback(text, persona, () => setSpeakingId(null));
          return;
        }

        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => {
          setSpeakingId(null);
          if (audioUrlRef.current === url) {
            URL.revokeObjectURL(url);
            audioUrlRef.current = null;
          }
        };
        audio.onerror = () => {
          speakWithBrowserFallback(text, persona, () => setSpeakingId(null));
        };
        await audio.play().catch(() => {
          speakWithBrowserFallback(text, persona, () => setSpeakingId(null));
        });
      } catch {
        speakWithBrowserFallback(text, persona, () => setSpeakingId(null));
      }
    },
    [persona, stopSpeaking, user]
  );

  const taskContext = useMemo(() => {
    const today = todayKey();
    const active = tasks.filter((t) => !t.archived);
    const openTasks = active
      .filter((t) => t.status !== "completed")
      .slice(0, 20)
      .map((t) => ({
        title: t.title,
        dueDate: t.dueDate || null,
        scheduledTime: t.scheduledTime || null,
        priority: t.priority,
        spaceName: spaces.find((s) => s.id === t.spaceId)?.name,
        overdue: isTaskOverdue(t),
      }));
    const completedToday = active.filter(
      (t) => t.status === "completed" && t.dueDate === today
    ).length;

    return {
      spaces: spaces.map((s) => ({ id: s.id, name: s.name })),
      openTasks,
      completedToday,
    };
  }, [tasks, spaces]);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || thinking) return;

      stopSpeaking();
      setError("");
      const userMsg: ChatMessage = {
        id: `u_${Date.now()}`,
        role: "user",
        text,
      };
      const nextHistory = [...messages, userMsg].slice(-10);
      setMessages((prev) => [...prev, userMsg]);
      setInput("");
      setThinking(true);

      try {
        const token = await user.getIdToken();
        const res = await fetch("/api/ai/chat", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: text,
            history: nextHistory.slice(0, -1).map((m) => ({
              role: m.role,
              text: m.text,
            })),
            persona,
            companionName,
            userName: user.displayName || "friend",
            todayDate: todayKey(),
            timezone: preferences.timezone || "UTC",
            context: taskContext,
          }),
        });

        const data = (await res.json()) as {
          reply?: string;
          suggestedTask?: SuggestedTask | null;
          error?: string;
        };

        if (!res.ok || !data.reply) {
          throw new Error(data.error || "Could not get a reply right now.");
        }

        const assistantMsg: ChatMessage = {
          id: `a_${Date.now()}`,
          role: "assistant",
          text: data.reply,
          suggestedTask: data.suggestedTask || null,
        };
        setMessages((prev) => [...prev, assistantMsg]);

        if (autoSpeak) {
          speakText(assistantMsg.id, assistantMsg.text);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Something went wrong.");
      } finally {
        setThinking(false);
      }
    },
    [
      autoSpeak,
      companionName,
      messages,
      persona,
      preferences.timezone,
      speakText,
      stopSpeaking,
      taskContext,
      thinking,
      user,
    ]
  );

  const handleToggleMic = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError("Voice input isn't supported in this browser — you can type below!");
      return;
    }

    stopSpeaking();
    setError("");
    const rec = new Ctor();
    rec.lang = "en-US";
    rec.interimResults = true;
    rec.continuous = false;

    let finalTranscript = "";
    rec.onresult = (event) => {
      let combined = "";
      for (let i = 0; i < event.results.length; i++) {
        combined += event.results[i][0]?.transcript || "";
      }
      finalTranscript = combined.trim();
      setInput(finalTranscript);
    };

    rec.onerror = () => {
      setListening(false);
    };

    rec.onend = () => {
      setListening(false);
      if (finalTranscript.trim()) {
        sendMessage(finalTranscript);
      }
    };

    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  const handleConfirmSuggestedTask = async (msg: ChatMessage) => {
    if (!msg.suggestedTask || msg.taskAdded) return;
    const targetSpace =
      msg.suggestedTask.spaceId &&
      spaces.some((s) => s.id === msg.suggestedTask!.spaceId)
        ? msg.suggestedTask.spaceId
        : defaultSpaceId || spaces[0]?.id;
    if (!targetSpace) return;

    await onAddTask({
      title: msg.suggestedTask.title,
      spaceId: targetSpace,
      priority: msg.suggestedTask.priority || "medium",
      dueDate: msg.suggestedTask.dueDate || todayKey(),
      scheduledTime: msg.suggestedTask.scheduledTime || null,
    });

    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, taskAdded: true } : m))
    );
  };

  return (
    <>
      {/* Floating Voice Companion Orb */}
      {!open && (
        <button
          type="button"
          className="ai-fab no-print"
          onClick={() => setOpen(true)}
          aria-label={`Open ${companionName} voice companion`}
          title={`Talk to ${companionName}`}
        >
          <Sparkles size={19} strokeWidth={2.2} />
          <span className="ai-fab-label">{companionName}</span>
        </button>
      )}

      {/* Responsive Chat & Voice Panel */}
      {open && (
        <div
          className="ai-panel-backdrop no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              stopSpeaking();
              setOpen(false);
            }
          }}
        >
          <div className="ai-panel" role="dialog" aria-label={`${companionName} AI Companion`}>
            {/* Header */}
            <div className="ai-panel-head">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div
                  className={`ai-orb-mini ${
                    listening
                      ? "is-listening"
                      : speakingId
                        ? "is-speaking"
                        : ""
                  }`}
                >
                  <Sparkles size={15} />
                </div>
                <div>
                  <strong style={{ fontSize: 14, display: "block", lineHeight: 1.2 }}>
                    {companionName}
                  </strong>
                  <span className="muted" style={{ fontSize: 11 }}>
                    {listening
                      ? "Listening…"
                      : thinking
                        ? "Thinking…"
                        : speakingId
                          ? "Speaking…"
                          : persona === "girl"
                            ? "Warm girl voice"
                            : persona === "boy"
                              ? "Chill boy voice"
                              : "Calm assistant"}
                  </span>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <button
                  type="button"
                  className="btn-icon"
                  title={autoSpeak ? "Mute auto-voice" : "Enable auto-voice"}
                  onClick={() => {
                    if (autoSpeak) stopSpeaking();
                    onUpdatePreferences({ aiAutoSpeak: !autoSpeak });
                  }}
                >
                  {autoSpeak ? <Volume2 size={15} /> : <VolumeX size={15} />}
                </button>
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => {
                    stopSpeaking();
                    setOpen(false);
                  }}
                  aria-label="Close companion"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Messages */}
            <div className="ai-messages" ref={scrollRef}>
              {messages.length === 0 ? (
                <div className="ai-welcome">
                  <div className="ai-welcome-orb">
                    <Sparkles size={22} />
                  </div>
                  <strong>
                    Hey {(user.displayName || "there").split(" ")[0]}! I&apos;m{" "}
                    {companionName}.
                  </strong>
                  <p className="muted" style={{ fontSize: 12.5 }}>
                    Tap the mic to talk with me or type below — I know your schedule
                    and can help you plan, add tasks, or just chat.
                  </p>
                  <div className="ai-starter-chips">
                    {QUICK_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        className="ai-starter-chip"
                        onClick={() => sendMessage(prompt)}
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className={`ai-bubble-row is-${m.role}`}>
                    <div className={`ai-bubble is-${m.role}`}>
                      <span>{m.text}</span>
                      {m.role === "assistant" && (
                        <button
                          type="button"
                          className="ai-replay-btn"
                          title={speakingId === m.id ? "Stop" : "Play voice"}
                          onClick={() =>
                            speakingId === m.id
                              ? stopSpeaking()
                              : speakText(m.id, m.text)
                          }
                        >
                          {speakingId === m.id ? (
                            <Square size={11} />
                          ) : (
                            <Volume2 size={12} />
                          )}
                        </button>
                      )}
                    </div>

                    {m.suggestedTask && (
                      <div className="ai-suggested-task">
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <strong style={{ fontSize: 12.5, display: "block" }}>
                            {m.suggestedTask.title}
                          </strong>
                          <span className="muted" style={{ fontSize: 11 }}>
                            {m.suggestedTask.dueDate || "Today"}
                            {m.suggestedTask.scheduledTime
                              ? ` · ${m.suggestedTask.scheduledTime}`
                              : ""}
                            {" · "}
                            {m.suggestedTask.priority}
                          </span>
                        </div>
                        <button
                          type="button"
                          className={m.taskAdded ? "btn-secondary" : "btn-primary-sm"}
                          style={{ padding: "5px 10px", fontSize: 11.5 }}
                          disabled={m.taskAdded}
                          onClick={() => handleConfirmSuggestedTask(m)}
                        >
                          {m.taskAdded ? (
                            <>
                              <Check size={12} />
                              Added
                            </>
                          ) : (
                            <>
                              <Plus size={12} />
                              Add
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}

              {thinking && (
                <div className="ai-bubble-row is-assistant">
                  <div className="ai-bubble is-assistant" style={{ opacity: 0.7 }}>
                    Thinking…
                  </div>
                </div>
              )}

              {error && (
                <div className="error-banner" style={{ marginTop: 4, fontSize: 12 }}>
                  <span>{error}</span>
                </div>
              )}
            </div>

            {/* Voice + Text Input Footer */}
            <form className="ai-composer" onSubmit={handleSubmit}>
              {speechSupported && (
                <button
                  type="button"
                  className={`ai-mic-btn ${listening ? "is-listening" : ""}`}
                  onClick={handleToggleMic}
                  aria-label={listening ? "Stop listening" : "Speak to companion"}
                  title={listening ? "Tap to stop" : "Tap to speak"}
                >
                  {listening ? <MicOff size={17} /> : <Mic size={17} />}
                </button>
              )}

              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  listening ? "Listening…" : `Message ${companionName}…`
                }
                disabled={thinking}
                maxLength={1200}
              />

              <button
                type="submit"
                className="btn-primary-sm"
                style={{ padding: "8px 11px" }}
                disabled={!input.trim() || thinking}
                aria-label="Send message"
              >
                <Send size={14} />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

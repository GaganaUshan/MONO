"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type User } from "firebase/auth";
import {
  Check,
  Ear,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  Send,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { isTaskOverdue, todayKey } from "@/lib/date-utils";
import { FinanceEntry, NoteVibe, Space, Task, TaskPriority, UserPreferences } from "@/types/mono";

export function MinoFaceIcon({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ display: "block", flexShrink: 0 }}
    >
      {/* Left antenna */}
      <path
        d="M 9.5 41 V 29.5 A 1.8 1.8 0 0 1 13.1 29.5 V 38.5 Z"
        fill="currentColor"
      />
      {/* Right antenna */}
      <path
        d="M 90.5 41 V 29.5 A 1.8 1.8 0 0 0 86.9 29.5 V 38.5 Z"
        fill="currentColor"
      />
      {/* Left headphone cup */}
      <path
        d="M 16.5 38.2 C 10.2 40.2 8.2 45.2 8.2 50 C 8.2 54.8 10.2 59.8 16.5 61.8 C 14.5 57.8 13.8 54 13.8 50 C 13.8 46 14.5 42.2 16.5 38.2 Z"
        fill="currentColor"
      />
      {/* Right headphone cup */}
      <path
        d="M 83.5 38.2 C 89.8 40.2 91.8 45.2 91.8 50 C 91.8 54.8 89.8 59.8 83.5 61.8 C 85.5 57.8 86.2 54 86.2 50 C 86.2 46 85.5 42.2 83.5 38.2 Z"
        fill="currentColor"
      />
      {/* Oval speech-bubble bot head with transparent rounded face visor cutout */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        fill="currentColor"
        d="M 50 20.5 C 69 20.5 84.2 33.4 84.2 50 C 84.2 66.6 69 79.5 50 79.5 C 43.2 79.5 36.9 77.9 31.6 75.1 C 29.1 77.3 25.8 78.7 23.4 78.7 C 24.9 76.4 26 73.7 26.2 71.1 C 19.8 65.8 15.8 58.3 15.8 50 C 15.8 33.4 31 20.5 50 20.5 Z M 34.5 33.2 H 65.5 C 72.8 33.2 77 39.2 77 50 C 77 60.8 72.8 66.8 65.5 66.8 H 34.5 C 27.2 66.8 23 60.8 23 50 C 23 39.2 27.2 33.2 34.5 33.2 Z"
      />
      {/* Left happy arched eye */}
      <path
        d="M 31.4 49.4 C 32.8 42.4 41.8 42.4 43.2 49.4 C 39.8 48.1 34.8 48.1 31.4 49.4 Z"
        fill="currentColor"
      />
      {/* Right happy arched eye */}
      <path
        d="M 56.8 49.4 C 58.2 42.4 67.2 42.4 68.6 49.4 C 65.2 48.1 60.2 48.1 56.8 49.4 Z"
        fill="currentColor"
      />
      {/* Tiny happy smile */}
      <path
        d="M 46.6 53.6 Q 50 57.6 53.4 53.6"
        stroke="currentColor"
        strokeWidth="2.9"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

interface SuggestedTask {
  title: string;
  dueDate: string | null;
  scheduledTime: string | null;
  priority: TaskPriority;
  spaceId: string | null;
}

interface SuggestedFinance {
  title: string;
  type: "expense" | "income";
  amount: number;
  category: string;
  date: string | null;
  status: "paid" | "received" | "to_be_paid" | "to_be_received";
}

interface SuggestedNote {
  title: string;
  content: string;
  vibe: NoteVibe;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  suggestedTask?: SuggestedTask | null;
  taskAdded?: boolean;
  proposedPlan?: SuggestedTask[] | null;
  planApproved?: boolean;
  suggestedFinance?: SuggestedFinance | null;
  financeAdded?: boolean;
  suggestedNote?: SuggestedNote | null;
  noteAdded?: boolean;
}

interface VoiceCompanionProps {
  user: User;
  preferences: UserPreferences;
  tasks: Task[];
  spaces: Space[];
  financeEntries?: FinanceEntry[];
  defaultSpaceId: string;
  autoOpen?: boolean;
  openSignal?: number;
  onAddTask: (payload: {
    title: string;
    spaceId: string;
    priority: TaskPriority;
    dueDate: string | null;
    scheduledTime?: string | null;
  }) => Promise<void>;
  onAddFinance?: (
    payload: Omit<FinanceEntry, "id" | "createdAt" | "updatedAt">
  ) => Promise<void>;
  onAddNote?: (payload: {
    title: string;
    content: string;
    vibe: NoteVibe;
  }) => Promise<void>;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
}

const QUICK_PROMPTS = [
  "Brief me on today",
  "Any schedule conflicts?",
  "Plan my free time today",
  "I have an idea to brainstorm",
];

// Flexible wake-word matcher: triggers on "Hey", "Hey Mino" (and phonetic variants), or "Mino"
const WAKE_WORD_REGEX =
  /^\s*(?:hey|hi|hello|okay|ok)\b(?:\s+(?:mino|meno|meeno|minow|minnow|minou|minu|meenu|meano|me\s*know|me\s*no|mean\s*o|mono|mina|mini|nino|neeno|vino|bino|reno|dino|mean))?[,.!\s]*|\b(?:hey|hi)\s+(?:mino|meno|meeno|minow|minnow|minu|meenu|me\s*know|me\s*no|mono|mina|mini|nino|vino|bino)\b[,.!\s]*|\b(?:mino|meeno|minu|meenu)\b[,.!\s]*/i;

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart?: (() => void) | null;
  onresult:
    | ((event: {
        resultIndex?: number;
        results: ArrayLike<{
          isFinal?: boolean;
          0?: { transcript: string };
        }>;
      }) => void)
    | null;
  onerror: ((event?: { error?: string }) => void) | null;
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

function pickWakeGreeting(
  _persona: "girl" | "boy" | "neutral",
  firstName: string
): string {
  const pool = [
    `Hey ${firstName}! I'm right here — what's up?`,
    `Heyy ${firstName}! Ready to take on the day together?`,
    `Hi ${firstName}! Tell me what's on your mind.`,
  ];
  return pool[Math.floor(Math.random() * pool.length)];
}

function speakWithBrowserVoice(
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
    const preferred =
      enVoices.find((v) =>
        /aria|jenny|samantha|ava|allison|google us english|zira|victoria|karen|female/i.test(
          v.name
        )
      ) || enVoices[0];
    if (preferred) utter.voice = preferred;
    utter.pitch = 1.1;
    utter.rate = 1.04;
  } else if (persona === "boy") {
    const preferred =
      enVoices.find((v) =>
        /guy|andrew|brian|christopher|daniel|alex|david|google uk english male|mark|male/i.test(
          v.name
        )
      ) || enVoices[0];
    if (preferred) utter.voice = preferred;
    utter.pitch = 0.92;
    utter.rate = 1.02;
  } else {
    if (enVoices[0]) utter.voice = enVoices[0];
    utter.pitch = 1.0;
    utter.rate = 1.02;
  }

  utter.onend = onEnd;
  utter.onerror = onEnd;
  window.speechSynthesis.speak(utter);
}

function base64ToAudioBlob(b64: string, mimeType = "audio/mpeg"): Blob {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function VoiceCompanion({
  user,
  preferences,
  tasks,
  spaces,
  financeEntries = [],
  defaultSpaceId,
  autoOpen,
  openSignal,
  onAddTask,
  onAddFinance,
  onAddNote,
  onUpdatePreferences,
}: VoiceCompanionProps) {
  // Mino has one signature brand, voice & personality across MONO
  const persona = "girl" as const;
  const companionName = "Mino";
  const autoSpeak = preferences.aiAutoSpeak !== false;
  const wakeWordEnabled = Boolean(preferences.aiWakeWordEnabled);
  const voiceSpeed = preferences.aiVoiceSpeed || "natural";
  const firstName =
    preferences.aiUserNickname?.trim() ||
    (user.displayName || "there").trim().split(" ")[0] ||
    "there";

  const [open, setOpen] = useState(false);
  const [compactMode, setCompactMode] = useState(false);
  const [pipSupported, setPipSupported] = useState(false);
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);
  const pipWinRef = useRef<Window | null>(null);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [thinking, setThinking] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceMode, setVoiceMode] = useState<"idle" | "active" | "paused">("idle");
  const [wakeActive, setWakeActive] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [speechSupported, setSpeechSupported] = useState(false);
  const [voiceEpoch, setVoiceEpoch] = useState(0);

  const voiceModeRef = useRef<"idle" | "active" | "paused">("idle");
  const openRef = useRef(false);
  const wakeActiveRef = useRef(false);
  const micGrantedRef = useRef(false);
  const endSpeechTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startActiveMicRef = useRef<() => void>(() => {});
  const sendMessageRef = useRef<(rawText: string) => void>(() => {});
  const speakTextRef = useRef<
    (
      msgId: string,
      text: string,
      options?: {
        forceInstant?: boolean;
        preloadedBlob?: Blob | null;
        onDone?: () => void;
      }
    ) => void
  >(() => {});
  const latestMetaRef = useRef({
    persona: "girl" as const,
    firstName: "there",
    autoSpeak: true,
  });
  latestMetaRef.current = { persona, firstName, autoSpeak };
  const [wakeBlockedReason, setWakeBlockedReason] = useState("");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUnlockedRef = useRef(false);
  const audioUrlRef = useRef<string | null>(null);
  const ttsCacheRef = useRef<Map<string, Blob>>(new Map());
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const wakeRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const noiseStreamRef = useRef<MediaStream | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const clearMicTimers = useCallback(() => {
    if (endSpeechTimerRef.current) {
      clearTimeout(endSpeechTimerRef.current);
      endSpeechTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    voiceModeRef.current = voiceMode;
  }, [voiceMode]);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    wakeActiveRef.current = wakeActive;
  }, [wakeActive]);

  useEffect(() => {
    if (autoOpen) {
      setOpen(true);
    }
  }, [autoOpen]);

  useEffect(() => {
    setSpeechSupported(Boolean(getSpeechRecognitionCtor()));
    setPipSupported(
      typeof window !== "undefined" && "documentPictureInPicture" in window
    );
    // Pre-warm browser voices list so instant playback picks the right voice immediately
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
    }
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, thinking, open]);

  // Verify mic permission ONCE per session (and immediately release stream tracks
  // so Windows/Android audio drivers don't lock the mic away from SpeechRecognition)
  const ensureMicPermission = useCallback(async () => {
    if (micGrantedRef.current) return true;
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      micGrantedRef.current = true;
      return true;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          noiseSuppression: true,
          echoCancellation: true,
          autoGainControl: true,
        },
      });
      stream.getTracks().forEach((t) => t.stop());
      micGrantedRef.current = true;
      return true;
    } catch {
      return false;
    }
  }, []);

  const releaseNoiseStream = useCallback(() => {
    if (noiseStreamRef.current) {
      noiseStreamRef.current.getTracks().forEach((t) => t.stop());
      noiseStreamRef.current = null;
    }
  }, []);

  // Unlock a persistent HTMLAudioElement on user tap so iOS Safari & Android Chrome
  // allow ElevenLabs MP3 playback immediately after async fetch() without needing a page refresh.
  const unlockMobileAudio = useCallback(() => {
    if (typeof window === "undefined") return;
    if (!audioRef.current) {
      const el = new Audio();
      el.setAttribute("playsinline", "true");
      el.preload = "auto";
      audioRef.current = el;
    }
    if (audioUnlockedRef.current) return;
    try {
      // Minimal 44-byte silent WAV to prime mobile autoplay policy inside a user gesture
      const el = audioRef.current;
      el.muted = true;
      el.src =
        "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
      const p = el.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          el.pause();
          el.currentTime = 0;
          el.muted = false;
          audioUnlockedRef.current = true;
        }).catch(() => {
          el.muted = false;
        });
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (openSignal && openSignal > 0) {
      unlockMobileAudio();
      setOpen(true);
    }
  }, [openSignal, unlockMobileAudio]);

  const handleClosePopOut = useCallback(() => {
    if (pipWinRef.current && !pipWinRef.current.closed) {
      try {
        pipWinRef.current.close();
      } catch {
        // ignore
      }
    }
    pipWinRef.current = null;
    setPipContainer(null);
  }, []);

  const handlePopOutMino = useCallback(async () => {
    if (typeof window === "undefined" || !("documentPictureInPicture" in window)) {
      return;
    }
    unlockMobileAudio();
    if (pipWinRef.current && !pipWinRef.current.closed) {
      pipWinRef.current.focus();
      return;
    }
    try {
      const dpip = (
        window as unknown as {
          documentPictureInPicture: {
            requestWindow: (opts: { width: number; height: number }) => Promise<Window>;
          };
        }
      ).documentPictureInPicture;
      const pipWin = await dpip.requestWindow({ width: 360, height: 245 });
      pipWinRef.current = pipWin;
      pipWin.document.title = `${companionName} — MONO`;

      // Mirror MONO's theme & custom accent CSS variables into the always-on-top window
      const srcRoot = document.documentElement;
      const dstRoot = pipWin.document.documentElement;
      if (srcRoot.dataset.theme) dstRoot.dataset.theme = srcRoot.dataset.theme;
      if (srcRoot.getAttribute("style")) {
        dstRoot.setAttribute("style", srcRoot.getAttribute("style") || "");
      }

      // Copy stylesheets so all MONO buttons, fonts & animations render identically
      document.querySelectorAll('link[rel="stylesheet"], style').forEach((node) => {
        try {
          pipWin.document.head.appendChild(node.cloneNode(true));
        } catch {
          // ignore cross-origin style cloning errors
        }
      });

      pipWin.document.body.className = "ai-pip-body";
      const mount = pipWin.document.createElement("div");
      mount.id = "mino-pip-root";
      pipWin.document.body.appendChild(mount);

      pipWin.addEventListener("pagehide", () => {
        pipWinRef.current = null;
        setPipContainer(null);
      });

      setPipContainer(mount);
      setOpen(false);
      setCompactMode(false);
    } catch {
      // User dismissed or browser blocked PiP
    }
  }, [companionName, unlockMobileAudio]);

  useEffect(() => {
    return () => {
      handleClosePopOut();
    };
  }, [handleClosePopOut]);

  const stopSpeaking = useCallback(() => {
    if (audioRef.current) {
      try {
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {
        // ignore
      }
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

  // Automatically refresh & re-arm the voice engine when opening/resuming MONO on mobile
  // (replaces needing a manual page refresh after returning from background or Home Screen)
  useEffect(() => {
    if (typeof window === "undefined") return;

    const refreshVoiceEngine = () => {
      clearMicTimers();
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      try {
        wakeRecRef.current?.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      wakeRecRef.current = null;
      micGrantedRef.current = false;
      audioUnlockedRef.current = false;
      setListening(false);
      setError("");
      setSpeechSupported(Boolean(getSpeechRecognitionCtor()));
      if ("speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
          window.speechSynthesis.getVoices();
        } catch {
          // ignore
        }
      }
      setVoiceEpoch((n) => n + 1);
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        refreshVoiceEngine();
      }
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        refreshVoiceEngine();
      }
    };
    const onFirstPointer = () => {
      unlockMobileAudio();
      // On cold PWA launch, Chrome may block SpeechRecognition until the first user tap:
      // automatically re-arm wake-word listening on first interaction without needing refresh.
      if (wakeWordEnabled && !wakeActiveRef.current && !openRef.current) {
        setVoiceEpoch((n) => n + 1);
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("pointerdown", onFirstPointer, { passive: true });
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("pointerdown", onFirstPointer);
    };
  }, [clearMicTimers, unlockMobileAudio, wakeWordEnabled]);

  useEffect(() => {
    return () => {
      clearMicTimers();
      stopSpeaking();
      recognitionRef.current?.stop();
      wakeRecRef.current?.stop();
      releaseNoiseStream();
    };
  }, [clearMicTimers, stopSpeaking, releaseNoiseStream]);

  const speakText = useCallback(
    async (
      msgId: string,
      text: string,
      options?: {
        forceInstant?: boolean;
        preloadedBlob?: Blob | null;
        onDone?: () => void;
      }
    ) => {
      stopSpeaking();
      setSpeakingId(msgId);
      const finish = () => {
        setSpeakingId(null);
        options?.onDone?.();
      };

      const playBlob = async (blob: Blob) => {
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        if (!audioRef.current) {
          const el = new Audio();
          el.setAttribute("playsinline", "true");
          audioRef.current = el;
        }
        const audio = audioRef.current;
        audio.muted = false;
        audio.src = url;
        audio.onended = () => {
          if (audioUrlRef.current === url) {
            URL.revokeObjectURL(url);
            audioUrlRef.current = null;
          }
          finish();
        };
        audio.onerror = () => {
          speakWithBrowserVoice(text, persona, finish);
        };
        await audio.play().catch(() => {
          speakWithBrowserVoice(text, persona, finish);
        });
      };

      // 1. If audio was returned inline from /api/ai/chat, play immediately (0ms extra network wait!)
      if (options?.preloadedBlob) {
        await playBlob(options.preloadedBlob);
        return;
      }

      // 2. Fast device voice mode (if explicitly chosen)
      if (voiceSpeed === "fast" && !options?.forceInstant) {
        speakWithBrowserVoice(text, persona, finish);
        return;
      }

      // 3. Cached Studio Human Voice (instant < 50ms playback!)
      const cacheKey = `${persona}::${text}`;
      const cached = ttsCacheRef.current.get(cacheKey);
      if (cached) {
        await playBlob(cached);
        return;
      }

      if (options?.forceInstant) {
        speakWithBrowserVoice(text, persona, finish);
        return;
      }

      // 4. Fetch Studio Neural Voice (Gemini Leda / Fenrir / Zephyr) — consistent voice every turn
      try {
        const token = await user.getIdToken();
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 11000);
        const res = await fetch("/api/ai/speak", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ text, persona }),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (!res.ok) {
          speakWithBrowserVoice(text, persona, finish);
          return;
        }

        const blob = await res.blob();
        if (ttsCacheRef.current.size > 15) ttsCacheRef.current.clear();
        ttsCacheRef.current.set(cacheKey, blob);
        await playBlob(blob);
      } catch {
        speakWithBrowserVoice(text, persona, finish);
      }
    },
    [persona, stopSpeaking, user, voiceSpeed]
  );

  const taskContext = useMemo(() => {
    const today = todayKey();
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const pad2 = (n: number) => String(n).padStart(2, "0");
    const fmtMins = (m: number) => `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
    const currentTime = fmtMins(nowMins);

    const active = tasks.filter((t) => !t.archived);
    const allOpen = active.filter((t) => t.status !== "completed");
    const overdueCount = allOpen.filter((t) => isTaskOverdue(t)).length;

    const todayOpen = allOpen.filter((t) => t.dueDate === today);
    const timedToday = todayOpen
      .filter((t) => t.scheduledTime && /^\d{2}:\d{2}$/.test(t.scheduledTime))
      .map((t) => {
        const [hh, mm] = (t.scheduledTime as string).split(":").map(Number);
        const start = hh * 60 + mm;
        return { title: t.title, time: t.scheduledTime as string, start, end: start + 45 };
      })
      .sort((a, b) => a.start - b.start);

    const conflicts: string[] = [];
    for (let i = 0; i < timedToday.length - 1; i++) {
      const curr = timedToday[i];
      const next = timedToday[i + 1];
      if (next.start - curr.start < 30) {
        conflicts.push(
          `${curr.time} "${curr.title}" overlaps with ${next.time} "${next.title}"`
        );
      }
    }

    // Compute open >=45m daytime windows between max(08:00, now) and 21:00
    const dayStart = Math.max(8 * 60, Math.ceil(nowMins / 15) * 15);
    const dayEnd = 21 * 60;
    const freeSlots: string[] = [];
    let cursor = dayStart;
    for (const blk of timedToday) {
      if (blk.end <= cursor) continue;
      if (blk.start - cursor >= 45 && cursor < dayEnd) {
        freeSlots.push(`${fmtMins(cursor)}-${fmtMins(Math.min(blk.start, dayEnd))}`);
      }
      cursor = Math.max(cursor, blk.end);
    }
    if (dayEnd - cursor >= 45) {
      freeSlots.push(`${fmtMins(cursor)}-${fmtMins(dayEnd)}`);
    }

    const workloadStatus: "light" | "balanced" | "packed" | "overloaded" =
      conflicts.length > 0 || todayOpen.length >= 7 || overdueCount >= 4
        ? "overloaded"
        : todayOpen.length >= 5
          ? "packed"
          : todayOpen.length >= 2
            ? "balanced"
            : "light";

    const openTasks = allOpen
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

    // Pre-compute compact Finance summary for Mino financial advice (0 extra latency)
    const monthPrefix = today.slice(0, 7);
    const currency = preferences.financeCurrency || "LKR";
    let monthIncome = 0;
    let monthExpense = 0;
    let toBePaidTotal = 0;
    let toBeReceivedTotal = 0;
    const overdueBills: string[] = [];
    const spendByCat = new Map<string, number>();

    for (const f of financeEntries) {
      if (f.status === "cancelled") continue;
      const isOverdue =
        f.status === "overdue" ||
        ((f.status === "to_be_paid" || f.status === "to_be_received") &&
          f.date < today);
      if (isOverdue) {
        overdueBills.push(`${f.title} (${currency} ${f.amount}, ${f.date})`);
      }
      if (f.type === "expense" && (f.status === "to_be_paid" || isOverdue)) {
        toBePaidTotal += f.amount;
      }
      if (f.type === "income" && (f.status === "to_be_received" || isOverdue)) {
        toBeReceivedTotal += f.amount;
      }
      if (f.date.startsWith(monthPrefix)) {
        if (f.type === "income") {
          monthIncome += f.amount;
        } else {
          monthExpense += f.amount;
          spendByCat.set(f.category, (spendByCat.get(f.category) || 0) + f.amount);
        }
      }
    }

    const topExpenseCategories = Array.from(spendByCat.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([cat, amt]) => `${cat}: ${currency} ${amt}`);

    const budgets = preferences.financeBudgets || {};
    const budgetAlerts = Object.entries(budgets)
      .filter(([, limit]) => typeof limit === "number" && limit > 0)
      .map(([cat, limit]) => {
        const spent = spendByCat.get(cat) || 0;
        const pct = Math.round((spent / limit) * 100);
        return { cat, spent, limit, pct };
      })
      .filter((b) => b.pct >= 80)
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 4)
      .map(
        (b) =>
          `${b.cat} at ${b.pct}% (${currency} ${b.spent}/${b.limit})`
      );

    const plan = preferences.financePlan;
    const forecasts = (preferences.financeForecasts || []).filter(
      (f) => !f.convertedToLedger
    );
    const activeEvents = preferences.financeEvents || [];
    const upcomingForecastTotal = forecasts
      .filter((f) => f.type === "expense")
      .reduce((s, f) => s + f.estimatedAmount, 0);
    const eventBudgetsSummary = activeEvents.slice(0, 3).map((ev) => {
      const alloc = ev.items.reduce((s, i) => s + i.amount, 0);
      return `${ev.title}: ${currency} ${alloc}/${ev.totalBudget}`;
    });

    const financeSummary =
      financeEntries.length > 0 ||
      Boolean(plan?.monthlyIncome) ||
      forecasts.length > 0 ||
      activeEvents.length > 0
        ? {
            currency,
            monthIncome,
            monthExpense,
            netBalance: monthIncome - monthExpense,
            toBePaidTotal,
            toBeReceivedTotal,
            overdueBills: overdueBills.slice(0, 4),
            topExpenseCategories,
            budgetAlerts,
            plannedMonthlyIncome: plan?.monthlyIncome || 0,
            savingsTargetPercent: plan?.savingsTargetPercent || 0,
            upcomingForecastTotal,
            eventBudgetsSummary,
          }
        : undefined;

    return {
      spaces: spaces.map((s) => ({ id: s.id, name: s.name })),
      openTasks,
      completedToday,
      scheduleAnalysis: {
        currentTime,
        freeSlots: freeSlots.slice(0, 6),
        conflicts: conflicts.slice(0, 5),
        workloadStatus,
        overdueCount,
      },
      financeSummary,
    };
  }, [
    tasks,
    spaces,
    financeEntries,
    preferences.financeCurrency,
    preferences.financeBudgets,
    preferences.financePlan,
    preferences.financeForecasts,
    preferences.financeEvents,
  ]);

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
            userName: firstName,
            todayDate: todayKey(),
            timezone: preferences.timezone || "UTC",
            withAudio: autoSpeak && voiceSpeed !== "fast",
            context: taskContext,
          }),
        });

        const data = (await res.json()) as {
          reply?: string;
          suggestedTask?: SuggestedTask | null;
          proposedPlan?: SuggestedTask[] | null;
          suggestedFinance?: SuggestedFinance | null;
          suggestedNote?: SuggestedNote | null;
          audioBase64?: string | null;
          audioMimeType?: string | null;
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
          proposedPlan:
            Array.isArray(data.proposedPlan) && data.proposedPlan.length > 0
              ? data.proposedPlan
              : null,
          suggestedFinance: data.suggestedFinance || null,
          suggestedNote: data.suggestedNote || null,
        };
        setMessages((prev) => [...prev, assistantMsg]);
        setThinking(false);

        const continueAfter = () => {
          const isVisibleUI =
            openRef.current ||
            Boolean(pipWinRef.current && !pipWinRef.current.closed);
          if (voiceModeRef.current === "active" && isVisibleUI) {
            // Brief 180ms handoff lets speaker echo fade & audio device release cleanly
            setTimeout(() => {
              if (voiceModeRef.current === "active") {
                startActiveMicRef.current();
              }
            }, 180);
          }
        };

        if (autoSpeak) {
          const preloadedBlob = data.audioBase64
            ? base64ToAudioBlob(
                data.audioBase64,
                data.audioMimeType || "audio/mpeg"
              )
            : null;
          speakText(assistantMsg.id, assistantMsg.text, {
            preloadedBlob,
            onDone: continueAfter,
          });
        } else {
          continueAfter();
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
      firstName,
      messages,
      persona,
      preferences.timezone,
      speakText,
      stopSpeaking,
      taskContext,
      thinking,
      user,
      voiceSpeed,
    ]
  );

  const startActiveMic = useCallback(
    (retryCount = 0) => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setError(
          "Voice input isn't supported in this browser — you can type below!"
        );
        return;
      }

      // Cleanly detach & stop any running wake-word or prior active recognizer
      // so Chrome doesn't collide or lock the microphone
      const prevWake = wakeRecRef.current;
      wakeRecRef.current = null;
      if (prevWake) {
        prevWake.onresult = null;
        prevWake.onerror = null;
        prevWake.onend = null;
        try {
          prevWake.stop();
        } catch {
          // ignore
        }
      }

      const prevActive = recognitionRef.current;
      recognitionRef.current = null;
      if (prevActive) {
        prevActive.onresult = null;
        prevActive.onerror = null;
        prevActive.onend = null;
        try {
          prevActive.stop();
        } catch {
          // ignore
        }
      }

      stopSpeaking();
      clearMicTimers();
      setError("");

      const rec = new Ctor();
      rec.lang = "en-US";
      rec.interimResults = true;
      // Keep continuous=true so Chrome doesn't give up after 3s of thinking silence;
      // our endSpeechTimerRef handles crisp 450-750ms auto-submit after you finish speaking.
      rec.continuous = true;

      let finalTranscript = "";
      let submitted = false;

      const isSurfaceActive = () =>
        openRef.current ||
        Boolean(pipWinRef.current && !pipWinRef.current.closed);

      const finalizeAndSend = () => {
        if (submitted) return;
        submitted = true;
        clearMicTimers();
        if (recognitionRef.current === rec) {
          recognitionRef.current = null;
        }
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        try {
          rec.stop();
        } catch {
          // ignore
        }
        setListening(false);
        const spoken = finalTranscript.trim();
        if (spoken) {
          if (
            /^(?:stop|pause|bye|goodbye|that'?s all|never\s*mind)[.!]?$/i.test(
              spoken
            )
          ) {
            setVoiceMode("idle");
            setInput("");
            return;
          }
          sendMessage(spoken);
        }
      };

      rec.onresult = (event) => {
        if (recognitionRef.current !== rec || submitted) return;
        let combined = "";
        let lastIsFinal = false;
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i]?.[0]?.transcript || "";
          if (i === event.results.length - 1) {
            lastIsFinal = Boolean(event.results[i]?.isFinal);
          }
        }
        finalTranscript = combined.trim();
        setInput(finalTranscript);

        // Submit rapidly after you finish speaking (~450ms on final, ~750ms on pause)
        // so total gap from your last word to Mino's voice stays right around ~1.2s
        if (endSpeechTimerRef.current) clearTimeout(endSpeechTimerRef.current);
        if (finalTranscript) {
          endSpeechTimerRef.current = setTimeout(
            () => {
              finalizeAndSend();
            },
            lastIsFinal ? 450 : 750
          );
        }
      };

      rec.onerror = (ev) => {
        if (recognitionRef.current !== rec) return;
        clearMicTimers();
        setListening(false);
        if (ev?.error === "not-allowed" || ev?.error === "service-not-allowed") {
          setVoiceMode("idle");
          setError(
            "Microphone permission was denied. Please allow mic access in your browser."
          );
          return;
        }
        // Transient errors ("no-speech", "aborted", "audio-capture", "network"):
        // recover automatically instead of leaving the user talking to a dead mic
        if (
          !submitted &&
          voiceModeRef.current === "active" &&
          isSurfaceActive() &&
          retryCount < 4
        ) {
          setTimeout(() => {
            if (voiceModeRef.current === "active" && isSurfaceActive()) {
              startActiveMic(retryCount + 1);
            }
          }, 280);
        }
      };

      rec.onend = () => {
        if (recognitionRef.current !== rec) return;
        recognitionRef.current = null;
        clearMicTimers();
        setListening(false);
        if (submitted) return;
        const spoken = finalTranscript.trim();
        if (spoken) {
          finalizeAndSend();
        } else if (voiceModeRef.current === "active" && isSurfaceActive()) {
          // Small delay prevents InvalidStateError on Chrome when re-arming mic
          setTimeout(() => {
            if (voiceModeRef.current === "active" && isSurfaceActive()) {
              startActiveMic(0);
            }
          }, 220);
        }
      };

      recognitionRef.current = rec;
      setListening(true);
      try {
        rec.start();
      } catch {
        if (recognitionRef.current === rec) recognitionRef.current = null;
        clearMicTimers();
        setListening(false);
        if (
          voiceModeRef.current === "active" &&
          isSurfaceActive() &&
          retryCount < 4
        ) {
          setTimeout(() => {
            if (voiceModeRef.current === "active" && isSurfaceActive()) {
              startActiveMic(retryCount + 1);
            }
          }, 300);
        }
      }
    },
    [clearMicTimers, sendMessage, stopSpeaking]
  );

  useEffect(() => {
    startActiveMicRef.current = startActiveMic;
  }, [startActiveMic]);

  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  useEffect(() => {
    speakTextRef.current = speakText;
  }, [speakText]);

  const handlePauseConversation = () => {
    clearMicTimers();
    stopSpeaking();
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    setListening(false);
    setVoiceMode("paused");
  };

  const handleResumeConversation = () => {
    unlockMobileAudio();
    setVoiceMode("active");
    startActiveMic();
  };

  const handleStopConversation = () => {
    clearMicTimers();
    stopSpeaking();
    const activeRec = recognitionRef.current;
    recognitionRef.current = null;
    try {
      activeRec?.stop();
    } catch {
      // ignore
    }
    setListening(false);
    setVoiceMode("idle");
  };

  const handleToggleMic = () => {
    unlockMobileAudio();
    if (listening) {
      handlePauseConversation();
      return;
    }
    setVoiceMode("active");
    startActiveMic();
  };

  // Hands-free "Hey Mino" background wake-word listener (when enabled & idle, including while popped out on Desktop!)
  useEffect(() => {
    if (
      !wakeWordEnabled ||
      !speechSupported ||
      (open && !pipContainer) ||
      listening ||
      Boolean(speakingId) ||
      thinking
    ) {
      try {
        wakeRecRef.current?.stop();
      } catch {
        // ignore
      }
      setWakeActive(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    let cancelled = false;
    let restartTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelayMs = 500;
    let lastStartedAt = 0;

    const isSurfaceVisible = () =>
      document.visibilityState === "visible" ||
      Boolean(pipWinRef.current && !pipWinRef.current.closed);

    const scheduleRestart = (delay = retryDelayMs) => {
      if (cancelled) return;
      if (restartTimer) clearTimeout(restartTimer);
      restartTimer = setTimeout(() => {
        if (!cancelled && isSurfaceVisible()) {
          startWakeListener();
        }
      }, delay);
    };

    const startWakeListener = () => {
      if (cancelled || !isSurfaceVisible()) return;

      // Detach & cleanly stop any previous stale instance so its delayed onend
      // cannot interfere with the brand-new recognizer on Desktop Chrome
      const prevWake = wakeRecRef.current;
      wakeRecRef.current = null;
      if (prevWake) {
        prevWake.onstart = null;
        prevWake.onresult = null;
        prevWake.onerror = null;
        prevWake.onend = null;
        try {
          prevWake.stop();
        } catch {
          // ignore
        }
      }

      const rec = new Ctor();
      rec.lang = "en-US";
      rec.interimResults = true;
      rec.continuous = true;

      rec.onstart = () => {
        if (cancelled || wakeRecRef.current !== rec) return;
        lastStartedAt = Date.now();
        retryDelayMs = 500;
        setWakeBlockedReason("");
        setWakeActive(true);
      };

      rec.onresult = (event) => {
        if (cancelled || wakeRecRef.current !== rec) return;
        retryDelayMs = 500;
        const startIdx = event.resultIndex || 0;
        for (let i = startIdx; i < event.results.length; i++) {
          const transcript = (event.results[i]?.[0]?.transcript || "").trim();
          const match = transcript.match(WAKE_WORD_REGEX);
          if (match) {
            cancelled = true;
            rec.onstart = null;
            rec.onresult = null;
            rec.onerror = null;
            rec.onend = null;
            if (wakeRecRef.current === rec) wakeRecRef.current = null;
            try {
              rec.stop();
            } catch {
              // ignore
            }
            setWakeActive(false);
            if (!pipWinRef.current || pipWinRef.current.closed) {
              setCompactMode(true);
              setOpen(true);
            }
            setVoiceMode("active");

            // Check if the user spoke a follow-up request right after "Hey / Hey Mino ..."
            const afterWake = transcript
              .slice((match.index || 0) + match[0].length)
              .trim();

            const meta = latestMetaRef.current;
            if (afterWake.length >= 5 && event.results[i]?.isFinal) {
              sendMessageRef.current(afterWake);
            } else {
              // Instant (< 0.5s) greeting by first name, then immediately listen for their reply
              const greeting = pickWakeGreeting(meta.persona, meta.firstName);
              const greetMsg: ChatMessage = {
                id: `w_${Date.now()}`,
                role: "assistant",
                text: greeting,
              };
              setMessages((prev) => [...prev, greetMsg]);
              if (meta.autoSpeak) {
                speakTextRef.current(greetMsg.id, greeting, {
                  onDone: () => {
                    startActiveMicRef.current();
                  },
                });
              } else {
                startActiveMicRef.current();
              }
            }
            return;
          }
        }
      };

      rec.onerror = (ev) => {
        if (wakeRecRef.current !== rec) return;
        if (ev?.error === "not-allowed" || ev?.error === "service-not-allowed") {
          cancelled = true;
          setWakeActive(false);
          setWakeBlockedReason("Microphone blocked in browser permissions");
          return;
        }
        if (ev?.error === "audio-capture") {
          setWakeBlockedReason("No microphone detected — check Windows mic settings");
        }
        // Transient errors ("no-speech", "aborted", "network", "audio-capture"):
        // keep alive with gentle backoff instead of dying silently
        setWakeActive(false);
        retryDelayMs = Math.min(retryDelayMs + 300, 2000);
        scheduleRestart(retryDelayMs);
      };

      rec.onend = () => {
        if (wakeRecRef.current !== rec) return;
        wakeRecRef.current = null;
        setWakeActive(false);
        if (!cancelled) {
          scheduleRestart(450);
        }
      };

      wakeRecRef.current = rec;
      try {
        rec.start();
      } catch {
        if (wakeRecRef.current === rec) wakeRecRef.current = null;
        setWakeActive(false);
        retryDelayMs = Math.min(retryDelayMs + 400, 2400);
        scheduleRestart(retryDelayMs);
      }
    };

    // Wait 350ms before starting so Desktop Chrome cleanly releases any active mic session
    // after closing Mino before re-arming the wake-word recognizer.
    scheduleRestart(350);

    // Watchdog:
    // 1. Re-arms every 6s if SpeechRecognition stopped while visible.
    // 2. Proactively refreshes Desktop Chrome's continuous stream every 45s so Google's
    //    60-second silent cloud timeout never leaves "Hey Mino" silently deaf on PC!
    const watchdog = setInterval(() => {
      if (cancelled || !isSurfaceVisible()) return;
      const staleOnDesktop =
        wakeActiveRef.current &&
        lastStartedAt > 0 &&
        Date.now() - lastStartedAt >= 45_000;
      if (!wakeActiveRef.current || staleOnDesktop) {
        startWakeListener();
      }
    }, 6000);

    return () => {
      cancelled = true;
      if (restartTimer) clearTimeout(restartTimer);
      clearInterval(watchdog);
      const curr = wakeRecRef.current;
      wakeRecRef.current = null;
      if (curr) {
        curr.onstart = null;
        curr.onresult = null;
        curr.onerror = null;
        curr.onend = null;
        try {
          curr.stop();
        } catch {
          // ignore
        }
      }
      setWakeActive(false);
    };
  }, [
    listening,
    open,
    pipContainer,
    speakingId,
    speechSupported,
    thinking,
    voiceEpoch,
    wakeWordEnabled,
  ]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    unlockMobileAudio();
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

  const handleApproveProposedPlan = async (msg: ChatMessage) => {
    if (!msg.proposedPlan || msg.proposedPlan.length === 0 || msg.planApproved) {
      return;
    }
    for (const item of msg.proposedPlan) {
      const targetSpace =
        item.spaceId && spaces.some((s) => s.id === item.spaceId)
          ? item.spaceId
          : defaultSpaceId || spaces[0]?.id;
      if (!targetSpace) continue;
      await onAddTask({
        title: item.title,
        spaceId: targetSpace,
        priority: item.priority || "medium",
        dueDate: item.dueDate || todayKey(),
        scheduledTime: item.scheduledTime || null,
      });
    }
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, planApproved: true } : m))
    );
  };

  const handleConfirmSuggestedFinance = async (msg: ChatMessage) => {
    if (!msg.suggestedFinance || msg.financeAdded || !onAddFinance) return;
    await onAddFinance({
      title: msg.suggestedFinance.title,
      type: msg.suggestedFinance.type,
      amount: msg.suggestedFinance.amount,
      category: msg.suggestedFinance.category || "Other",
      date: msg.suggestedFinance.date || todayKey(),
      status: msg.suggestedFinance.status,
      recurring: "none",
      notes: "Logged via Mino",
    });
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, financeAdded: true } : m))
    );
  };

  const handleConfirmSuggestedNote = async (msg: ChatMessage) => {
    if (!msg.suggestedNote || msg.noteAdded || !onAddNote) return;
    await onAddNote({
      title: msg.suggestedNote.title,
      content: msg.suggestedNote.content,
      vibe: msg.suggestedNote.vibe,
    });
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, noteAdded: true } : m))
    );
  };

  return (
    <>
      {/* Floating Voice Companion Orb */}
      {!open && (
        <button
          type="button"
          className={`ai-fab no-print ${wakeActive ? "is-wake-ready" : ""}`}
          onClick={() => {
            unlockMobileAudio();
            setCompactMode(false);
            setOpen(true);
          }}
          aria-label={`Open ${companionName} voice companion`}
          title={
            wakeBlockedReason
              ? wakeBlockedReason
              : wakeActive
                ? `Listening for "Hey ${companionName}" — or click to open`
                : `Talk to ${companionName}`
          }
        >
          <MinoFaceIcon size={24} />
          <span className="ai-fab-label">{companionName}</span>
          {wakeActive && (
            <span className="ai-wake-dot" title='Listening for "Hey Mino"' />
          )}
        </button>
      )}

      {/* Cute Compact Floating Mino Pop-Up Dialog (triggered by "Hey Mino" or Minimize — Mobile & PC) */}
      {open && compactMode && (() => {
        const lastAssistant = [...messages]
          .reverse()
          .find((m) => m.role === "assistant");
        return (
          <div
            className="ai-popup-wrap no-print"
            role="dialog"
            aria-label={`${companionName} quick assistant`}
          >
            <div className="ai-popup-card">
              <div className="ai-popup-top">
                <div
                  className={`ai-popup-orb ${
                    listening
                      ? "is-listening"
                      : speakingId
                        ? "is-speaking"
                        : ""
                  }`}
                >
                  <MinoFaceIcon size={24} />
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 6,
                    }}
                  >
                    <strong style={{ fontSize: 13.5 }}>{companionName}</strong>
                    <span
                      className="muted"
                      style={{ fontSize: 11, fontWeight: 500 }}
                    >
                      {listening
                        ? "Listening…"
                        : thinking
                          ? "Thinking…"
                          : speakingId
                            ? "Speaking…"
                            : voiceMode === "paused"
                              ? "Paused"
                              : "Ready"}
                    </span>
                  </div>
                  <p className="ai-popup-text">
                    {listening && input
                      ? `"${input}"`
                      : lastAssistant?.text ||
                        `Hey ${firstName}! What's on your mind?`}
                  </p>
                </div>
              </div>

              {lastAssistant?.suggestedTask && (
                <div className="ai-suggested-task" style={{ marginTop: 2 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong style={{ fontSize: 12, display: "block" }}>
                      {lastAssistant.suggestedTask.title}
                    </strong>
                    <span className="muted" style={{ fontSize: 10.5 }}>
                      {lastAssistant.suggestedTask.dueDate || "Today"}
                      {lastAssistant.suggestedTask.scheduledTime
                        ? ` · ${lastAssistant.suggestedTask.scheduledTime}`
                        : ""}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={
                      lastAssistant.taskAdded
                        ? "btn-secondary"
                        : "btn-primary-sm"
                    }
                    style={{ padding: "4px 9px", fontSize: 11 }}
                    disabled={lastAssistant.taskAdded}
                    onClick={() => handleConfirmSuggestedTask(lastAssistant)}
                  >
                    {lastAssistant.taskAdded ? "Added ✓" : "+ Add"}
                  </button>
                </div>
              )}

              {lastAssistant?.proposedPlan &&
                lastAssistant.proposedPlan.length > 0 && (
                  <div className="ai-suggested-task" style={{ marginTop: 2 }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>
                      Plan ({lastAssistant.proposedPlan.length} items)
                    </span>
                    <button
                      type="button"
                      className={
                        lastAssistant.planApproved
                          ? "btn-secondary"
                          : "btn-primary-sm"
                      }
                      style={{ padding: "4px 9px", fontSize: 11 }}
                      disabled={lastAssistant.planApproved}
                      onClick={() => handleApproveProposedPlan(lastAssistant)}
                    >
                      {lastAssistant.planApproved
                        ? "Approved ✓"
                        : "Approve plan"}
                    </button>
                  </div>
                )}

              {lastAssistant?.suggestedFinance && onAddFinance && (
                <div className="ai-suggested-task" style={{ marginTop: 2 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong style={{ fontSize: 12, display: "block" }}>
                      {lastAssistant.suggestedFinance.title}
                    </strong>
                    <span className="muted" style={{ fontSize: 10.5 }}>
                      {preferences.financeCurrency || "LKR"}{" "}
                      {lastAssistant.suggestedFinance.amount.toLocaleString()} ·{" "}
                      {lastAssistant.suggestedFinance.category}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={
                      lastAssistant.financeAdded
                        ? "btn-secondary"
                        : "btn-primary-sm"
                    }
                    style={{ padding: "4px 9px", fontSize: 11 }}
                    disabled={lastAssistant.financeAdded}
                    onClick={() => handleConfirmSuggestedFinance(lastAssistant)}
                  >
                    {lastAssistant.financeAdded ? "Logged ✓" : "+ Log"}
                  </button>
                </div>
              )}

              {lastAssistant?.suggestedNote && onAddNote && (
                <div className="ai-suggested-task" style={{ marginTop: 2 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong style={{ fontSize: 12, display: "block" }}>
                      {lastAssistant.suggestedNote.title}
                    </strong>
                    <span className="muted" style={{ fontSize: 10.5 }}>
                      Diary ({lastAssistant.suggestedNote.vibe})
                    </span>
                  </div>
                  <button
                    type="button"
                    className={
                      lastAssistant.noteAdded
                        ? "btn-secondary"
                        : "btn-primary-sm"
                    }
                    style={{ padding: "4px 9px", fontSize: 11 }}
                    disabled={lastAssistant.noteAdded}
                    onClick={() => handleConfirmSuggestedNote(lastAssistant)}
                  >
                    {lastAssistant.noteAdded ? "Saved ✓" : "+ Save"}
                  </button>
                </div>
              )}

              <div className="ai-popup-actions">
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  {speechSupported && (
                    <button
                      type="button"
                      className={
                        listening ? "btn-primary-sm" : "btn-secondary"
                      }
                      style={{ padding: "5px 10px", fontSize: 11.5 }}
                      onClick={
                        listening
                          ? handlePauseConversation
                          : handleResumeConversation
                      }
                    >
                      {listening ? <Pause size={12} /> : <Mic size={12} />}
                      {listening ? "Pause" : "Talk"}
                    </button>
                  )}
                  {(voiceMode !== "idle" || Boolean(speakingId)) && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "5px 9px", fontSize: 11.5 }}
                      onClick={handleStopConversation}
                    >
                      <Square size={11} />
                      Stop
                    </button>
                  )}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  {pipSupported && (
                    <button
                      type="button"
                      className="btn-icon"
                      title="Pop out always-on-top Mino window on Desktop"
                      aria-label="Pop out Mino on Desktop"
                      onClick={handlePopOutMino}
                    >
                      <PictureInPicture2 size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-icon"
                    title="Expand full chat"
                    aria-label="Expand full chat"
                    onClick={() => setCompactMode(false)}
                  >
                    <Maximize2 size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    title="Dismiss Mino"
                    aria-label="Dismiss Mino"
                    onClick={() => {
                      handleStopConversation();
                      setCompactMode(false);
                      setOpen(false);
                    }}
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Responsive Full Chat & Voice Panel */}
      {open && !compactMode && (
        <div
          className="ai-panel-backdrop no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              handleStopConversation();
              setOpen(false);
            }
          }}
        >
          <div
            className="ai-panel"
            role="dialog"
            aria-label={`${companionName} AI Companion`}
          >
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
                  <MinoFaceIcon size={22} />
                </div>
                <div>
                  <strong
                    style={{ fontSize: 14, display: "block", lineHeight: 1.2 }}
                  >
                    {companionName}
                  </strong>
                  <span className="muted" style={{ fontSize: 11 }}>
                    {listening
                      ? "Listening (noise-cancelled)…"
                      : thinking
                        ? "Thinking…"
                        : speakingId
                          ? "Speaking…"
                          : wakeActive
                            ? `Say "Hey ${companionName}" anytime`
                            : "Your MONO companion"}
                  </span>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                {speechSupported && (
                  <button
                    type="button"
                    className="btn-icon"
                    style={{
                      color: wakeWordEnabled ? "var(--accent-text)" : undefined,
                    }}
                    title={
                      wakeWordEnabled
                        ? 'Disable "Hey Mino" wake word'
                        : 'Enable "Hey Mino" hands-free wake word'
                    }
                    onClick={() =>
                      onUpdatePreferences({
                        aiWakeWordEnabled: !wakeWordEnabled,
                      })
                    }
                  >
                    <Ear size={15} />
                  </button>
                )}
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
                {pipSupported && (
                  <button
                    type="button"
                    className="btn-icon"
                    title="Pop out always-on-top Mino window on Desktop"
                    aria-label="Pop out Mino on Desktop"
                    onClick={handlePopOutMino}
                  >
                    <PictureInPicture2 size={14} />
                  </button>
                )}
                <button
                  type="button"
                  className="btn-icon"
                  title="Compact floating pop-up"
                  aria-label="Minimize to floating pop-up"
                  onClick={() => setCompactMode(true)}
                >
                  <Minimize2 size={14} />
                </button>
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => {
                    handleStopConversation();
                    setCompactMode(false);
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
                    <MinoFaceIcon size={32} />
                  </div>
                  <strong>
                    Hey {firstName}! I&apos;m {companionName}.
                  </strong>
                  <p className="muted" style={{ fontSize: 12.5 }}>
                    Tap the mic to talk with noise cancellation, or enable the{" "}
                    <strong>&ldquo;Hey {companionName}&rdquo;</strong> ear icon
                    above for hands-free wakeup.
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
                          className={
                            m.taskAdded ? "btn-secondary" : "btn-primary-sm"
                          }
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

                    {m.proposedPlan && m.proposedPlan.length > 0 && (
                      <div
                        className="ai-suggested-task"
                        style={{
                          flexDirection: "column",
                          alignItems: "stretch",
                          gap: 8,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                          }}
                        >
                          <strong style={{ fontSize: 12 }}>
                            Proposed plan ({m.proposedPlan.length} items)
                          </strong>
                          <button
                            type="button"
                            className={
                              m.planApproved ? "btn-secondary" : "btn-primary-sm"
                            }
                            style={{ padding: "4px 10px", fontSize: 11.5 }}
                            disabled={m.planApproved}
                            onClick={() => handleApproveProposedPlan(m)}
                          >
                            {m.planApproved ? (
                              <>
                                <Check size={12} />
                                Approved
                              </>
                            ) : (
                              <>
                                <Plus size={12} />
                                Approve plan
                              </>
                            )}
                          </button>
                        </div>
                        <div style={{ display: "grid", gap: 5 }}>
                          {m.proposedPlan.map((item, idx) => (
                            <div
                              key={`${m.id}_plan_${idx}`}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 8,
                                fontSize: 12,
                                paddingTop: idx > 0 ? 4 : 0,
                                borderTop:
                                  idx > 0 ? "1px solid var(--line)" : "none",
                              }}
                            >
                              <span style={{ fontWeight: 500, minWidth: 0 }}>
                                {item.title}
                              </span>
                              <span
                                className="muted"
                                style={{
                                  fontSize: 11,
                                  whiteSpace: "nowrap",
                                  flexShrink: 0,
                                }}
                              >
                                {item.scheduledTime || item.dueDate || "Today"}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {m.suggestedFinance && onAddFinance && (
                      <div className="ai-suggested-task">
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <strong style={{ fontSize: 12.5, display: "block" }}>
                            {m.suggestedFinance.title}
                          </strong>
                          <span className="muted" style={{ fontSize: 11 }}>
                            {m.suggestedFinance.type === "income" ? "+" : "-"}
                            {preferences.financeCurrency || "LKR"}{" "}
                            {m.suggestedFinance.amount.toLocaleString()} ·{" "}
                            {m.suggestedFinance.category} ·{" "}
                            {m.suggestedFinance.date || "Today"}
                          </span>
                        </div>
                        <button
                          type="button"
                          className={
                            m.financeAdded ? "btn-secondary" : "btn-primary-sm"
                          }
                          style={{ padding: "5px 10px", fontSize: 11.5 }}
                          disabled={m.financeAdded}
                          onClick={() => handleConfirmSuggestedFinance(m)}
                        >
                          {m.financeAdded ? (
                            <>
                              <Check size={12} />
                              Logged
                            </>
                          ) : (
                            <>
                              <Plus size={12} />
                              Log {m.suggestedFinance.type}
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {m.suggestedNote && onAddNote && (
                      <div className="ai-suggested-task">
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <strong style={{ fontSize: 12.5, display: "block" }}>
                            {m.suggestedNote.title}
                          </strong>
                          <span
                            className="muted"
                            style={{
                              fontSize: 11,
                              display: "block",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {m.suggestedNote.vibe} · {m.suggestedNote.content}
                          </span>
                        </div>
                        <button
                          type="button"
                          className={
                            m.noteAdded ? "btn-secondary" : "btn-primary-sm"
                          }
                          style={{ padding: "5px 10px", fontSize: 11.5 }}
                          disabled={m.noteAdded}
                          onClick={() => handleConfirmSuggestedNote(m)}
                        >
                          {m.noteAdded ? (
                            <>
                              <Check size={12} />
                              Saved
                            </>
                          ) : (
                            <>
                              <Plus size={12} />
                              Save to Diary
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

            {/* Live Continuous Conversation Control Bar (Pause / Resume / Stop) */}
            {voiceMode !== "idle" && (
              <div className="ai-voice-bar">
                <div className="ai-voice-bar-status">
                  <span
                    className={`ai-voice-live-dot ${
                      voiceMode === "paused" ? "is-paused" : ""
                    }`}
                  />
                  <span>
                    {voiceMode === "paused"
                      ? "Voice paused"
                      : listening
                        ? "Live voice · Listening…"
                        : thinking
                          ? "Live voice · Thinking…"
                          : speakingId
                            ? "Live voice · Speaking…"
                            : "Live voice · Ready"}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  {voiceMode === "active" ? (
                    <button
                      type="button"
                      className="ai-voice-ctrl-btn"
                      onClick={handlePauseConversation}
                      title="Pause voice conversation"
                      aria-label="Pause voice conversation"
                    >
                      <Pause size={13} />
                      <span>Pause</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="ai-voice-ctrl-btn is-resume"
                      onClick={handleResumeConversation}
                      title="Resume voice conversation"
                      aria-label="Resume voice conversation"
                    >
                      <Play size={13} />
                      <span>Resume</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="ai-voice-ctrl-btn is-stop"
                    onClick={handleStopConversation}
                    title="Stop voice conversation"
                    aria-label="Stop voice conversation"
                  >
                    <Square size={12} />
                    <span>Stop</span>
                  </button>
                </div>
              </div>
            )}

            {/* Voice + Text Input Footer */}
            <form className="ai-composer" onSubmit={handleSubmit}>
              {speechSupported && (
                <button
                  type="button"
                  className={`ai-mic-btn ${listening ? "is-listening" : ""}`}
                  onClick={handleToggleMic}
                  aria-label={listening ? "Stop listening" : "Speak to Mino"}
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
      {/* Always-on-Top Desktop Pop-out Mino Window (Document Picture-in-Picture, PC Chrome/Edge) */}
      {pipContainer &&
        createPortal(
          (() => {
            const lastAssistant = [...messages]
              .reverse()
              .find((m) => m.role === "assistant");
            return (
              <div className="ai-pip-shell">
                <div className="ai-popup-top">
                  <div
                    className={`ai-popup-orb ${
                      listening
                        ? "is-listening"
                        : speakingId
                          ? "is-speaking"
                          : ""
                    }`}
                  >
                    <MinoFaceIcon size={24} />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 6,
                      }}
                    >
                      <strong style={{ fontSize: 13.5 }}>{companionName}</strong>
                      <span className="muted" style={{ fontSize: 11 }}>
                        {listening
                          ? "Listening…"
                          : thinking
                            ? "Thinking…"
                            : speakingId
                              ? "Speaking…"
                              : wakeActive
                                ? 'Say "Hey Mino"'
                                : "Ready"}
                      </span>
                    </div>
                    <p className="ai-popup-text" style={{ WebkitLineClamp: 3 }}>
                      {listening && input
                        ? `"${input}"`
                        : lastAssistant?.text ||
                          `Hey ${firstName}! Minimize MONO anytime — I'm right here on your desktop.`}
                    </p>
                  </div>
                </div>

                {lastAssistant?.suggestedTask && (
                  <div className="ai-suggested-task" style={{ marginTop: 2 }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong style={{ fontSize: 12, display: "block" }}>
                        {lastAssistant.suggestedTask.title}
                      </strong>
                      <span className="muted" style={{ fontSize: 10.5 }}>
                        {lastAssistant.suggestedTask.dueDate || "Today"}
                        {lastAssistant.suggestedTask.scheduledTime
                          ? ` · ${lastAssistant.suggestedTask.scheduledTime}`
                          : ""}
                      </span>
                    </div>
                    <button
                      type="button"
                      className={
                        lastAssistant.taskAdded
                          ? "btn-secondary"
                          : "btn-primary-sm"
                      }
                      style={{ padding: "4px 9px", fontSize: 11 }}
                      disabled={lastAssistant.taskAdded}
                      onClick={() => handleConfirmSuggestedTask(lastAssistant)}
                    >
                      {lastAssistant.taskAdded ? "Added ✓" : "+ Add"}
                    </button>
                  </div>
                )}

                {lastAssistant?.proposedPlan &&
                  lastAssistant.proposedPlan.length > 0 && (
                    <div className="ai-suggested-task" style={{ marginTop: 2 }}>
                      <span style={{ fontSize: 12, fontWeight: 600 }}>
                        Plan ({lastAssistant.proposedPlan.length} items)
                      </span>
                      <button
                        type="button"
                        className={
                          lastAssistant.planApproved
                            ? "btn-secondary"
                            : "btn-primary-sm"
                        }
                        style={{ padding: "4px 9px", fontSize: 11 }}
                        disabled={lastAssistant.planApproved}
                        onClick={() => handleApproveProposedPlan(lastAssistant)}
                      >
                        {lastAssistant.planApproved
                          ? "Approved ✓"
                          : "Approve plan"}
                      </button>
                    </div>
                  )}

                <form
                  onSubmit={handleSubmit}
                  style={{ display: "flex", gap: 6, alignItems: "center" }}
                >
                  {speechSupported && (
                    <button
                      type="button"
                      className={listening ? "btn-primary-sm" : "btn-secondary"}
                      style={{ padding: "6px 9px", fontSize: 11.5 }}
                      onClick={
                        listening
                          ? handlePauseConversation
                          : handleResumeConversation
                      }
                      title={listening ? "Pause mic" : "Talk to Mino"}
                    >
                      {listening ? <Pause size={13} /> : <Mic size={13} />}
                    </button>
                  )}
                  <input
                    className="input"
                    style={{
                      flex: 1,
                      padding: "6px 10px",
                      fontSize: 12,
                      minWidth: 0,
                    }}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={`Ask ${companionName}…`}
                    disabled={thinking}
                  />
                  <button
                    type="submit"
                    className="btn-primary-sm"
                    style={{ padding: "6px 9px" }}
                    disabled={!input.trim() || thinking}
                    aria-label="Send"
                  >
                    <Send size={13} />
                  </button>
                  {(voiceMode !== "idle" || Boolean(speakingId)) && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "6px 8px" }}
                      onClick={handleStopConversation}
                      title="Stop voice"
                    >
                      <Square size={12} />
                    </button>
                  )}
                </form>
              </div>
            );
          })(),
          pipContainer
        )}
    </>
  );
}

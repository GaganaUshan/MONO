"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type User } from "firebase/auth";
import {
  BookOpen,
  CalendarDays,
  Check,
  Feather,
  Inbox,
  ListPlus,
  Maximize2,
  Minimize2,
  Pin,
  Plus,
  Search,
  Share2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { addDaysKey, todayKey } from "@/lib/date-utils";
import { Note, NoteFont, NoteVibe, Space, Task } from "@/types/mono";
import { NoteShareModal } from "./note-share-modal";
import { TaskRow } from "./task-row";

interface NotesInboxViewProps {
  user: User;
  photoURL?: string | null;
  penName?: string;
  accentColor: string;
  spaces: Space[];
  inboxTasks: Task[];
  quickTitle: string;
  quickSpaceId: string;
  submitting: boolean;
  onQuickTitleChange: (val: string) => void;
  onQuickAdd: (e: FormEvent) => Promise<void>;
  onScheduleTask: (taskId: string, dueDate: string) => Promise<void>;
  onToggleTask: (task: Task) => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
  onConvertNoteToTask: (title: string, notes: string) => Promise<void>;
  onToast: (type: "success" | "error", text: string) => void;
  refreshKey?: number;
}

const VIBES: Array<{ id: NoteVibe; label: string }> = [
  { id: "note", label: "Note" },
  { id: "poem", label: "Poem" },
  { id: "journal", label: "Journal" },
  { id: "quote", label: "Quote" },
  { id: "idea", label: "Idea" },
];

const FONTS: Array<{ id: NoteFont; label: string }> = [
  { id: "serif", label: "Editorial" },
  { id: "sans", label: "Clean" },
  { id: "mono", label: "Typewriter" },
];

const WRITING_PROMPTS = [
  "What small moment today made you pause and smile?",
  "If tonight had a color and a quiet melody, what would it feel like?",
  "Write three honest lines to the version of yourself one year from now.",
  "What is one thing you're quietly grateful for today?",
  "Describe a memory that still feels warm whenever it crosses your mind.",
  "What weight are you ready to set down before tomorrow begins?",
  "Write two poetic lines about someone or something that brings you peace.",
];

export function NotesInboxView({
  user,
  photoURL,
  penName,
  accentColor,
  spaces,
  inboxTasks,
  quickTitle,
  quickSpaceId,
  submitting,
  onQuickTitleChange,
  onQuickAdd,
  onScheduleTask,
  onToggleTask,
  onEditTask,
  onDeleteTask,
  onConvertNoteToTask,
  onToast,
  refreshKey = 0,
}: NotesInboxViewProps) {
  const today = todayKey();
  const tomorrow = addDaysKey(today, 1);

  const [section, setSection] = useState<"notes" | "inbox">("notes");
  const [notes, setNotes] = useState<Note[]>([]);
  const [loadingNotes, setLoadingNotes] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [vibeFilter, setVibeFilter] = useState<"all" | NoteVibe>("all");
  const [noteQuery, setNoteQuery] = useState("");
  const [focusMode, setFocusMode] = useState(false);
  const [shareNote, setShareNote] = useState<Note | null>(null);
  const [promptIdx, setPromptIdx] = useState<number | null>(null);

  // Active editor state
  const [draftTitle, setDraftTitle] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [draftVibe, setDraftVibe] = useState<NoteVibe>("poem");
  const [draftFont, setDraftFont] = useState<NoteFont>("serif");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadNotes = useCallback(async () => {
    setLoadingNotes(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/notes", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Could not load notes.");
      const data = (await res.json()) as { notes: Note[] };
      const list = data.notes || [];
      setNotes(list);
      if (list.length > 0 && !selectedId) {
        const first = list[0];
        setSelectedId(first.id);
        setDraftTitle(first.title);
        setDraftContent(first.content);
        setDraftVibe(first.vibe);
        setDraftFont(first.font);
      }
    } catch (err) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Could not load notes."
      );
    } finally {
      setLoadingNotes(false);
    }
  }, [user, onToast, selectedId]);

  useEffect(() => {
    loadNotes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, refreshKey]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === selectedId) || null,
    [notes, selectedId]
  );

  const selectNote = (note: Note) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    setSelectedId(note.id);
    setDraftTitle(note.title);
    setDraftContent(note.content);
    setDraftVibe(note.vibe);
    setDraftFont(note.font);
    setSaveState("idle");
  };

  const persistPatch = useCallback(
    async (
      id: string,
      patch: Partial<Pick<Note, "title" | "content" | "vibe" | "font" | "pinned">>
    ) => {
      setSaveState("saving");
      try {
        const token = await user.getIdToken();
        const res = await fetch("/api/notes", {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ id, ...patch }),
        });
        if (!res.ok) throw new Error("Save failed");
        const data = (await res.json()) as { updatedAt?: string };
        setNotes((prev) =>
          prev
            .map((n) =>
              n.id === id
                ? { ...n, ...patch, updatedAt: data.updatedAt || n.updatedAt }
                : n
            )
            .sort((a, b) => {
              if (Boolean(a.pinned) !== Boolean(b.pinned)) {
                return a.pinned ? -1 : 1;
              }
              return (b.updatedAt || "").localeCompare(a.updatedAt || "");
            })
        );
        setSaveState("saved");
      } catch {
        setSaveState("idle");
      }
    },
    [user]
  );

  const scheduleAutoSave = (
    id: string,
    next: { title: string; content: string; vibe: NoteVibe; font: NoteFont }
  ) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    setSaveState("saving");
    saveTimerRef.current = setTimeout(() => {
      persistPatch(id, next);
    }, 650);
  };

  const handleCreateNote = async (
    presetVibe: NoteVibe = "note",
    initialTitle = ""
  ) => {
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: initialTitle,
          content: "",
          vibe: presetVibe,
          font:
            presetVibe === "poem" ||
            presetVibe === "quote" ||
            presetVibe === "journal"
              ? "serif"
              : "sans",
          pinned: false,
        }),
      });
      const data = (await res.json()) as { note?: Note; error?: string };
      if (!res.ok || !data.note) {
        throw new Error(data.error || "Could not create note.");
      }
      setNotes((prev) => [data.note!, ...prev]);
      selectNote(data.note);
    } catch (err) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Could not create note."
      );
    }
  };

  const handleOpenTodaysDiary = async () => {
    const todayLabel = new Date().toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
    const existing = notes.find(
      (n) =>
        n.vibe === "journal" &&
        n.title.trim().toLowerCase() === todayLabel.toLowerCase()
    );
    if (existing) {
      setVibeFilter("all");
      selectNote(existing);
      onToast("success", `Opened today's diary (${todayLabel}).`);
      return;
    }
    setVibeFilter("all");
    await handleCreateNote("journal", todayLabel);
  };

  const handleDeleteNote = async (note: Note) => {
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/notes?id=${encodeURIComponent(note.id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Could not delete note.");
      const remaining = notes.filter((n) => n.id !== note.id);
      setNotes(remaining);
      if (selectedId === note.id) {
        if (remaining.length > 0) {
          selectNote(remaining[0]);
        } else {
          setSelectedId(null);
          setDraftTitle("");
          setDraftContent("");
        }
      }
      onToast("success", "Note deleted.");
    } catch (err) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Could not delete note."
      );
    }
  };

  const filteredNotes = useMemo(() => {
    const q = noteQuery.trim().toLowerCase();
    return notes.filter((n) => {
      if (vibeFilter !== "all" && n.vibe !== vibeFilter) return false;
      if (q) {
        return (
          n.title.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [notes, vibeFilter, noteQuery]);

  const wordStats = useMemo(() => {
    const trimmed = draftContent.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const lines = trimmed ? trimmed.split(/\n/).length : 0;
    return { words, lines };
  }, [draftContent]);

  return (
    <div style={{ display: "grid", gap: 16, marginTop: 18 }}>
      {/* Section Switcher: Writing Studio vs Quick Task Inbox */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <div className="segmented">
          <button
            type="button"
            className={section === "notes" ? "active" : ""}
            onClick={() => setSection("notes")}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <Feather size={13} />
            <span>Notes & Writing</span>
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, opacity: 0.75 }}>
              {notes.length}
            </span>
          </button>
          <button
            type="button"
            className={section === "inbox" ? "active" : ""}
            onClick={() => setSection("inbox")}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <Inbox size={13} />
            <span>Task Inbox</span>
            {inboxTasks.length > 0 && (
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, opacity: 0.75 }}>
                {inboxTasks.length}
              </span>
            )}
          </button>
        </div>

        {section === "notes" && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleOpenTodaysDiary}
              title="Open or start today's dated diary entry"
            >
              <CalendarDays size={13} />
              Today&apos;s entry
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => handleCreateNote("poem")}
            >
              <Feather size={13} />
              New poem
            </button>
            <button
              type="button"
              className="btn-primary-sm"
              onClick={() => handleCreateNote("note")}
            >
              <Plus size={14} />
              New note
            </button>
          </div>
        )}
      </div>

      {/* SECTION 1: NOTES & POETRY WRITING STUDIO */}
      {section === "notes" && (
        <div className={`notes-studio ${focusMode ? "is-focus" : ""}`}>
          {/* Left Notes Sidebar */}
          {!focusMode && (
            <aside className="panel notes-rail">
              <div className="tasks-search-wrap" style={{ minWidth: 0 }}>
                <Search size={13} />
                <input
                  value={noteQuery}
                  onChange={(e) => setNoteQuery(e.target.value)}
                  placeholder="Search notes & poems…"
                />
                {noteQuery && (
                  <button
                    type="button"
                    className="search-clear"
                    onClick={() => setNoteQuery("")}
                    aria-label="Clear search"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <div className="notes-vibe-chips">
                <button
                  type="button"
                  className={`notes-vibe-chip ${vibeFilter === "all" ? "active" : ""}`}
                  onClick={() => setVibeFilter("all")}
                >
                  All
                </button>
                {VIBES.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className={`notes-vibe-chip ${vibeFilter === v.id ? "active" : ""}`}
                    onClick={() => setVibeFilter(v.id)}
                  >
                    {v.label}
                  </button>
                ))}
              </div>

              <div className="notes-list">
                {loadingNotes ? (
                  <p className="muted" style={{ fontSize: 12.5, padding: 8 }}>
                    Loading your notes…
                  </p>
                ) : filteredNotes.length > 0 ? (
                  filteredNotes.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      className={`note-list-card ${
                        selectedId === n.id ? "active" : ""
                      }`}
                      onClick={() => selectNote(n)}
                    >
                      <div className="note-list-top">
                        <span className="note-list-title">
                          {n.title.trim() || "Untitled"}
                        </span>
                        {n.pinned && (
                          <Pin size={11} style={{ color: "var(--accent-text)", flexShrink: 0 }} />
                        )}
                      </div>
                      <p className="note-list-preview">
                        {n.content.trim().slice(0, 80) || "Empty canvas…"}
                      </p>
                      <div className="note-list-meta">
                        <span className="pill" style={{ fontSize: 10, padding: "1px 6px" }}>
                          {n.vibe}
                        </span>
                        <span>
                          {n.updatedAt
                            ? new Date(n.updatedAt).toLocaleDateString("en-US", {
                                month: "short",
                                day: "numeric",
                              })
                            : "Just now"}
                        </span>
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="empty-state" style={{ padding: "24px 12px" }}>
                    <BookOpen size={20} />
                    <strong>Your canvas is quiet</strong>
                    <span>Create a note, journal entry, or poem above.</span>
                  </div>
                )}
              </div>
            </aside>
          )}

          {/* Right Atmospheric Writing Canvas */}
          <section className="panel notes-editor">
            {activeNote ? (
              <>
                <div className="notes-editor-toolbar">
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <select
                      className="select-pill"
                      value={draftVibe}
                      onChange={(e) => {
                        const v = e.target.value as NoteVibe;
                        setDraftVibe(v);
                        persistPatch(activeNote.id, { vibe: v });
                      }}
                      aria-label="Note vibe"
                    >
                      {VIBES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>

                    <div className="segmented">
                      {FONTS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          className={draftFont === f.id ? "active" : ""}
                          onClick={() => {
                            setDraftFont(f.id);
                            persistPatch(activeNote.id, { font: f.id });
                          }}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn-icon"
                      title={activeNote.pinned ? "Unpin note" : "Pin note"}
                      style={{
                        color: activeNote.pinned ? "var(--accent-text)" : undefined,
                      }}
                      onClick={() =>
                        persistPatch(activeNote.id, { pinned: !activeNote.pinned })
                      }
                    >
                      <Pin size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      title={focusMode ? "Exit focus mode" : "Distraction-free focus mode"}
                      onClick={() => setFocusMode((f) => !f)}
                    >
                      {focusMode ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "6px 10px", fontSize: 12 }}
                      title="Convert this note into a scheduled MONO task"
                      onClick={async () => {
                        const title =
                          draftTitle.trim() ||
                          draftContent.trim().split("\n")[0]?.slice(0, 120) ||
                          "Note task";
                        await onConvertNoteToTask(title, draftContent.trim());
                      }}
                    >
                      <ListPlus size={13} />
                      To Task
                    </button>
                    <button
                      type="button"
                      className="btn-primary-sm"
                      style={{ padding: "6px 12px", fontSize: 12 }}
                      onClick={() =>
                        setShareNote({
                          ...activeNote,
                          title: draftTitle,
                          content: draftContent,
                          vibe: draftVibe,
                          font: draftFont,
                        })
                      }
                    >
                      <Share2 size={13} />
                      Share Card
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      title="Spark a diary or poetry prompt"
                      onClick={() =>
                        setPromptIdx((prev) =>
                          prev === null
                            ? Math.floor(Math.random() * WRITING_PROMPTS.length)
                            : (prev + 1) % WRITING_PROMPTS.length
                        )
                      }
                    >
                      <Sparkles size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      title="Delete note"
                      onClick={() => handleDeleteNote(activeNote)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {promptIdx !== null && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "8px 12px",
                      marginBottom: 10,
                      borderRadius: 10,
                      border: "1px solid var(--accent-border)",
                      background: "var(--accent-dim)",
                      fontSize: 12.5,
                      flexWrap: "wrap",
                    }}
                  >
                    <span style={{ color: "var(--text)", flex: 1, minWidth: 180 }}>
                      <Sparkles
                        size={12}
                        style={{
                          display: "inline",
                          marginRight: 6,
                          color: "var(--accent-text)",
                        }}
                      />
                      {WRITING_PROMPTS[promptIdx]}
                    </span>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: "4px 8px", fontSize: 11 }}
                        onClick={() => {
                          const p = WRITING_PROMPTS[promptIdx];
                          const nextContent = draftContent.trim()
                            ? `${draftContent.trim()}\n\n${p}\n`
                            : `${p}\n\n`;
                          setDraftContent(nextContent);
                          scheduleAutoSave(activeNote.id, {
                            title: draftTitle,
                            content: nextContent,
                            vibe: draftVibe,
                            font: draftFont,
                          });
                          setPromptIdx(null);
                        }}
                      >
                        Insert
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: "4px 8px", fontSize: 11 }}
                        onClick={() =>
                          setPromptIdx((promptIdx + 1) % WRITING_PROMPTS.length)
                        }
                      >
                        Next
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        style={{ width: 24, height: 24 }}
                        onClick={() => setPromptIdx(null)}
                        aria-label="Dismiss prompt"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  </div>
                )}

                <input
                  className={`notes-title-input font-${draftFont}`}
                  value={draftTitle}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDraftTitle(val);
                    scheduleAutoSave(activeNote.id, {
                      title: val,
                      content: draftContent,
                      vibe: draftVibe,
                      font: draftFont,
                    });
                  }}
                  placeholder={
                    draftVibe === "poem"
                      ? "Poem title…"
                      : draftVibe === "journal"
                        ? "Today's reflection…"
                        : "Untitled note…"
                  }
                  maxLength={200}
                />

                <textarea
                  className={`notes-body-textarea font-${draftFont}`}
                  value={draftContent}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDraftContent(val);
                    scheduleAutoSave(activeNote.id, {
                      title: draftTitle,
                      content: val,
                      vibe: draftVibe,
                      font: draftFont,
                    });
                  }}
                  placeholder={
                    draftVibe === "poem"
                      ? "Write your verses here…\nLine breaks and stanzas are preserved cleanly on your Share Card."
                      : "Start writing freely… ideas, journal entries, quotes, or meeting notes."
                  }
                />

                <div className="notes-editor-footer">
                  <span>
                    {wordStats.words} {wordStats.words === 1 ? "word" : "words"} ·{" "}
                    {wordStats.lines} {wordStats.lines === 1 ? "line" : "lines"}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    {saveState === "saving" && "Saving…"}
                    {saveState === "saved" && (
                      <>
                        <Check size={12} style={{ color: "var(--accent-text)" }} />
                        Saved
                      </>
                    )}
                  </span>
                </div>
              </>
            ) : (
              <div className="empty-state" style={{ margin: "auto", padding: "56px 24px" }}>
                <Feather size={28} style={{ color: "var(--accent-text)" }} />
                <strong>A quiet space for notes, thoughts, and poetry</strong>
                <span>
                  Write freely in Editorial Serif, Clean Sans, or Typewriter Mono — and turn
                  any verse or note into a Spotify-style Share Card.
                </span>
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn-primary-sm"
                    onClick={() => handleCreateNote("poem")}
                  >
                    <Feather size={14} />
                    Start a poem
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => handleCreateNote("note")}
                  >
                    <Plus size={14} />
                    Start a note
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* SECTION 2: QUICK UNSCHEDULED TASK INBOX */}
      {section === "inbox" && (
        <div style={{ display: "grid", gap: 20 }}>
          <div className="panel">
            <div className="panel-header">
              <h2>Quick capture to Task Inbox</h2>
            </div>
            <form className="quick-add-main" onSubmit={onQuickAdd}>
              <input
                value={quickTitle}
                onChange={(e) => onQuickTitleChange(e.target.value)}
                placeholder="Dump a task into your Inbox without picking a date yet…"
                maxLength={280}
                required
              />
              <button
                type="submit"
                className="btn-primary-sm"
                disabled={!quickTitle.trim() || !quickSpaceId || submitting}
              >
                <Plus size={15} />
                Capture
              </button>
            </form>
          </div>

          <div className="panel">
            <div className="panel-header">
              <h2>
                Untriaged tasks
                <span className="count-chip">{inboxTasks.length}</span>
              </h2>
            </div>

            {inboxTasks.length ? (
              <div className="task-list">
                {inboxTasks.map((t) => (
                  <div key={t.id} style={{ display: "grid", gap: 6 }}>
                    <TaskRow
                      task={t}
                      space={spaces.find((s) => s.id === t.spaceId)}
                      onToggle={onToggleTask}
                      onEdit={onEditTask}
                      onDelete={onDeleteTask}
                    />
                    <div
                      style={{
                        display: "flex",
                        gap: 6,
                        paddingLeft: 32,
                        flexWrap: "wrap",
                      }}
                    >
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: "4px 10px", fontSize: 11.5 }}
                        onClick={() => onScheduleTask(t.id, today)}
                      >
                        Schedule today
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: "4px 10px", fontSize: 11.5 }}
                        onClick={() => onScheduleTask(t.id, tomorrow)}
                      >
                        Tomorrow
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <strong>Inbox zero</strong>
                <span>Every captured task has been scheduled or started.</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Spotify-Lyrics-Style Share Card Modal */}
      {shareNote && (
        <NoteShareModal
          note={shareNote}
          authorName={
            penName?.trim() ||
            user.displayName ||
            user.email?.split("@")[0] ||
            "MONO"
          }
          authorPhotoUrl={photoURL}
          accentColor={accentColor}
          onClose={() => setShareNote(null)}
        />
      )}
    </div>
  );
}

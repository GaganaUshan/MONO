"use client";

import { FormEvent, useEffect, useState } from "react";
import { Check, Copy, ExternalLink, Plus, Trash2, Video, X } from "lucide-react";
import { addDaysKey, todayKey } from "@/lib/date-utils";
import {
  PRIORITY_LABELS,
  RECURRENCE_LABELS,
  RECURRENCE_OPTIONS,
  RecurrenceRule,
  Space,
  STATUS_LABELS,
  Subtask,
  TASK_PRIORITIES,
  TASK_STATUSES,
  Task,
  TaskPriority,
  TaskStatus,
  taskInputSchema,
} from "@/types/mono";

interface TaskDrawerProps {
  task: Task | null;
  spaces: Space[];
  onClose: () => void;
  onSave: (
    taskId: string,
    updates: {
      title: string;
      notes: string;
      spaceId: string;
      status: TaskStatus;
      priority: TaskPriority;
      dueDate: string | null;
      scheduledTime: string | null;
      deadline: string | null;
      subtasks: Subtask[];
      recurrence: RecurrenceRule;
      reminderMinutes: number | null;
      starred: boolean;
    }
  ) => Promise<void>;
  onDelete: (task: Task) => Promise<void>;
  onDuplicate?: (task: Task) => Promise<void>;
}

export function TaskDrawer({
  task,
  spaces,
  onClose,
  onSave,
  onDelete,
  onDuplicate,
}: TaskDrawerProps) {
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [spaceId, setSpaceId] = useState("");
  const [status, setStatus] = useState<TaskStatus>("upcoming");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [dueDate, setDueDate] = useState("");
  const [scheduledTime, setScheduledTime] = useState("");
  const [deadline, setDeadline] = useState("");
  const [recurrence, setRecurrence] = useState<RecurrenceRule>("none");
  const [reminderMinutes, setReminderMinutes] = useState<string>("");
  const [starred, setStarred] = useState(false);
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [newSubtask, setNewSubtask] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setNotes(task.notes || "");
    setSpaceId(task.spaceId || spaces[0]?.id || "");
    setStatus(task.status);
    setPriority(task.priority);
    setDueDate(task.dueDate || "");
    setScheduledTime(task.scheduledTime || "");
    setDeadline(task.deadline || "");
    setRecurrence(task.recurrence || "none");
    setReminderMinutes(
      typeof task.reminderMinutes === "number"
        ? String(task.reminderMinutes)
        : ""
    );
    setStarred(Boolean(task.starred));
    setSubtasks(task.subtasks || []);
    setNewSubtask("");
    setError("");
  }, [task, spaces]);

  useEffect(() => {
    if (!task) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [task, onClose]);

  if (!task) return null;

  const addSubtask = () => {
    const clean = newSubtask.trim();
    if (!clean) return;
    setSubtasks((prev) => [
      ...prev,
      { id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, title: clean, completed: false },
    ]);
    setNewSubtask("");
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");

    const reminderVal = reminderMinutes ? Number(reminderMinutes) : null;
    const parsed = taskInputSchema.safeParse({
      title,
      notes,
      spaceId,
      status,
      priority,
      dueDate: dueDate || null,
      scheduledTime: scheduledTime || null,
      deadline: deadline || null,
      subtasks,
      recurrence,
      starred,
      reminderMinutes: reminderVal,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Please check your inputs.");
      return;
    }

    setSaving(true);
    try {
      await onSave(task.id, {
        title: parsed.data.title,
        notes: parsed.data.notes || "",
        spaceId: parsed.data.spaceId,
        status: parsed.data.status,
        priority: parsed.data.priority,
        dueDate: parsed.data.dueDate || null,
        scheduledTime: parsed.data.scheduledTime || null,
        deadline: parsed.data.deadline || null,
        subtasks: parsed.data.subtasks || [],
        recurrence: parsed.data.recurrence || "none",
        reminderMinutes: parsed.data.reminderMinutes ?? null,
        starred: Boolean(parsed.data.starred),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save task.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      await onDelete(task);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete task.");
      setSaving(false);
    }
  };

  return (
    <div
      className="drawer-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Edit task"
    >
      <form className="drawer-panel" onSubmit={handleSubmit}>
        <div className="drawer-header">
          <h2>Task details</h2>
          <div style={{ display: "flex", gap: 6 }}>
            {onDuplicate && (
              <button
                type="button"
                className="btn-icon"
                title="Duplicate task"
                onClick={async () => {
                  await onDuplicate(task);
                  onClose();
                }}
              >
                <Copy size={15} />
              </button>
            )}
            <button
              type="button"
              className="btn-icon"
              onClick={onClose}
              aria-label="Close drawer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {task.meetingUrl && (
          <a
            href={task.meetingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary-sm"
            style={{ width: "100%", justifyContent: "center" }}
          >
            <Video size={14} />
            Join Google Meet
            <ExternalLink size={13} />
          </a>
        )}

        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="edit-title">Title</label>
          <input
            id="edit-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={280}
            required
          />
        </div>

        <div className="drawer-grid-2">
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="edit-space">Space</label>
            <select
              id="edit-space"
              value={spaceId}
              onChange={(e) => setSpaceId(e.target.value)}
              required
            >
              {spaces.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="edit-priority">Priority</label>
            <select
              id="edit-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
            >
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABELS[p]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="drawer-grid-2">
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="edit-status">Status</label>
            <select
              id="edit-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as TaskStatus)}
            >
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </div>

          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="edit-recurrence">Recurrence</label>
            <select
              id="edit-recurrence"
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value as RecurrenceRule)}
            >
              {RECURRENCE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {RECURRENCE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="drawer-grid-2">
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="edit-due">Scheduled date</label>
            <input
              id="edit-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>

          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="edit-time">Scheduled time</label>
            <input
              id="edit-time"
              type="time"
              value={scheduledTime}
              onChange={(e) => setScheduledTime(e.target.value)}
            />
          </div>
        </div>

        <div className="drawer-grid-2">
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="edit-deadline">Hard deadline</label>
            <input
              id="edit-deadline"
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </div>

          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="edit-reminder">Reminder</label>
            <select
              id="edit-reminder"
              value={reminderMinutes}
              onChange={(e) => setReminderMinutes(e.target.value)}
            >
              <option value="">No reminder</option>
              <option value="0">At scheduled time</option>
              <option value="5">5 minutes before</option>
              <option value="10">10 minutes before</option>
              <option value="15">15 minutes before</option>
              <option value="30">30 minutes before</option>
              <option value="60">1 hour before</option>
              <option value="1440">1 day before</option>
            </select>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: "5px 10px", fontSize: 12 }}
            onClick={() => setDueDate(addDaysKey(dueDate || todayKey(), 1))}
          >
            Snooze +1 day
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: "5px 10px", fontSize: 12 }}
            onClick={() => setDueDate(addDaysKey(dueDate || todayKey(), 7))}
          >
            Snooze +1 week
          </button>
        </div>

        {/* Subtasks */}
        <div style={{ display: "grid", gap: 8 }}>
          <label style={{ fontSize: 12, color: "var(--text-soft)" }}>
            Subtasks ({subtasks.filter((s) => s.completed).length}/{subtasks.length})
          </label>
          <div style={{ display: "flex", gap: 6 }}>
            <input
              className="input"
              value={newSubtask}
              onChange={(e) => setNewSubtask(e.target.value)}
              placeholder="Add a step…"
              maxLength={200}
              style={{ padding: "8px 10px" }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addSubtask();
                }
              }}
            />
            <button
              type="button"
              className="btn-secondary"
              onClick={addSubtask}
            >
              <Plus size={14} />
            </button>
          </div>

          {subtasks.length > 0 && (
            <div style={{ display: "grid", gap: 6 }}>
              {subtasks.map((sub) => (
                <div className="subtask-item" key={sub.id}>
                  <button
                    type="button"
                    className={`check-btn ${sub.completed ? "checked" : ""}`}
                    onClick={() =>
                      setSubtasks((prev) =>
                        prev.map((item) =>
                          item.id === sub.id
                            ? { ...item, completed: !item.completed }
                            : item
                        )
                      )
                    }
                  >
                    {sub.completed && <Check size={12} strokeWidth={3} />}
                  </button>
                  <span
                    className={sub.completed ? "done" : ""}
                    style={{ flex: 1, fontSize: 13 }}
                  >
                    {sub.title}
                  </span>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() =>
                      setSubtasks((prev) =>
                        prev.filter((item) => item.id !== sub.id)
                      )
                    }
                    aria-label="Remove subtask"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="edit-notes">Notes</label>
          <textarea
            id="edit-notes"
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Context, links, or next steps…"
            maxLength={2000}
          />
        </div>

        {error && <div className="error-banner">{error}</div>}

        <div className="drawer-footer">
          <button
            type="button"
            className="btn-danger-sm"
            onClick={handleDelete}
            disabled={saving}
          >
            <Trash2 size={14} />
            Delete
          </button>

          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary-sm" disabled={saving}>
              {saving ? "Saving…" : "Save changes"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

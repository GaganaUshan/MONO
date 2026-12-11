"use client";

import {
  Calendar,
  Check,
  Clock,
  Flag,
  ListChecks,
  Pencil,
  Repeat,
  Star,
  Trash2,
  Video,
} from "lucide-react";
import { formatShortDate, isTaskOverdue } from "@/lib/date-utils";
import { PRIORITY_LABELS, Space, STATUS_LABELS, Task } from "@/types/mono";

interface TaskRowProps {
  task: Task;
  space?: Space;
  onToggle: (task: Task) => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  onToggleStar?: (task: Task) => void;
}

export function TaskRow({
  task,
  space,
  onToggle,
  onEdit,
  onDelete,
  onToggleStar,
}: TaskRowProps) {
  const completed = task.status === "completed";
  const overdue = isTaskOverdue(task);
  const subtasksTotal = task.subtasks?.length || 0;
  const subtasksDone =
    task.subtasks?.filter((s) => s.completed).length || 0;

  return (
    <div className={`task-row ${completed ? "is-completed" : ""}`}>
      <button
        type="button"
        className={`check-btn ${completed ? "checked" : ""}`}
        onClick={() => onToggle(task)}
        aria-label={
          completed
            ? `Mark "${task.title}" as open`
            : `Complete "${task.title}"`
        }
      >
        {completed && <Check size={14} strokeWidth={3} />}
      </button>

      <div
        className="task-main"
        onClick={() => onEdit(task)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onEdit(task);
          }
        }}
      >
        <div className="task-title-line">
          <span className={`task-title ${completed ? "done" : ""}`}>
            {task.title}
          </span>
          {task.syncSource === "google" && (
            <span className="pill" title="Synced from Google Calendar">
              GCal
            </span>
          )}
        </div>

        <div className="task-subline">
          <span className={`pill priority-${task.priority}`}>
            {PRIORITY_LABELS[task.priority]}
          </span>

          {task.status === "in_progress" && (
            <span className="pill status-in_progress">
              {STATUS_LABELS[task.status]}
            </span>
          )}

          <span>{space?.name || "Unassigned"}</span>

          {task.dueDate && (
            <span className={`pill ${overdue ? "overdue" : ""}`}>
              <Calendar size={11} />
              {formatShortDate(task.dueDate)}
              {task.scheduledTime ? ` · ${task.scheduledTime}` : ""}
            </span>
          )}

          {task.deadline && (
            <span
              className={`pill ${
                !completed && task.deadline < new Date().toISOString().slice(0, 10)
                  ? "overdue"
                  : ""
              }`}
              title="Hard deadline"
            >
              <Flag size={11} />
              Due {formatShortDate(task.deadline)}
            </span>
          )}

          {subtasksTotal > 0 && (
            <span className="pill">
              <ListChecks size={11} />
              {subtasksDone}/{subtasksTotal}
            </span>
          )}

          {task.recurrence && task.recurrence !== "none" && (
            <span className="pill" title={`Repeats ${task.recurrence}`}>
              <Repeat size={11} />
              {task.recurrence}
            </span>
          )}

          {typeof task.reminderMinutes === "number" && (
            <span className="pill" title="Reminder set">
              <Clock size={11} />
              {task.reminderMinutes}m
            </span>
          )}

          {task.meetingUrl && (
            <a
              href={task.meetingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="pill"
              style={{
                borderColor: "var(--accent-border)",
                background: "var(--accent-dim)",
                color: "var(--accent-text)",
              }}
              onClick={(e) => e.stopPropagation()}
              title="Join Google Meet"
            >
              <Video size={11} />
              Join Meet
            </a>
          )}
        </div>
      </div>

      <div className="task-actions">
        {onToggleStar && (
          <button
            type="button"
            className="btn-icon"
            onClick={() => onToggleStar(task)}
            aria-label={task.starred ? "Unstar task" : "Star task"}
            title={task.starred ? "Starred" : "Star"}
            style={{ color: task.starred ? "var(--accent)" : undefined }}
          >
            <Star
              size={14}
              fill={task.starred ? "currentColor" : "none"}
            />
          </button>
        )}
        <button
          type="button"
          className="btn-icon"
          onClick={() => onEdit(task)}
          aria-label={`Edit "${task.title}"`}
          title="Edit task"
        >
          <Pencil size={14} />
        </button>
        <button
          type="button"
          className="btn-icon"
          onClick={() => onDelete(task)}
          aria-label={`Delete "${task.title}"`}
          title="Delete task"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

"use client";

import { FormEvent, useMemo, useState } from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import {
  addDaysKey,
  formatShortDate,
  getMonthGrid,
  getWeekDates,
  todayKey,
} from "@/lib/date-utils";
import { Space, Task, TaskPriority } from "@/types/mono";
import { TaskRow } from "./task-row";

interface CalendarViewProps {
  tasks: Task[];
  spaces: Space[];
  defaultSpaceId: string;
  onAddTask: (payload: {
    title: string;
    spaceId: string;
    priority: TaskPriority;
    dueDate: string;
  }) => Promise<void>;
  onScheduleTask: (taskId: string, dueDate: string) => Promise<void>;
  onToggleTask: (task: Task) => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
}

type CalMode = "month" | "week" | "day" | "agenda";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function CalendarView({
  tasks,
  spaces,
  defaultSpaceId,
  onAddTask,
  onScheduleTask,
  onToggleTask,
  onEditTask,
  onDeleteTask,
}: CalendarViewProps) {
  const today = todayKey();
  const [mode, setMode] = useState<CalMode>("month");
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDate, setSelectedDate] = useState(today);
  const [quickTitle, setQuickTitle] = useState("");
  const [busy, setBusy] = useState(false);

  const cells = useMemo(
    () => getMonthGrid(cursor.year, cursor.month),
    [cursor.year, cursor.month]
  );

  const weekDates = useMemo(() => getWeekDates(selectedDate), [selectedDate]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, Task[]>();
    const addEntry = (dateKey: string, task: Task) => {
      const list = map.get(dateKey) || [];
      if (!list.some((existing) => existing.id === task.id)) {
        list.push(task);
        map.set(dateKey, list);
      }
    };

    const windowStart = cells[0]?.dateKey || today;
    const windowEnd = cells[cells.length - 1]?.dateKey || today;

    for (const t of tasks) {
      if (!t.dueDate || t.archived) continue;
      addEntry(t.dueDate, t);

      // Project recurring tasks virtually across visible calendar dates (zero duplicate DB records)
      if (!t.recurrence || t.recurrence === "none" || t.status === "completed") {
        continue;
      }
      const [sy, sm, sd] = t.dueDate.split("-").map(Number);
      if (!sy || !sm || !sd) continue;
      const startDt = new Date(sy, sm - 1, sd);

      for (const cell of cells) {
        if (cell.dateKey <= t.dueDate || cell.dateKey < windowStart || cell.dateKey > windowEnd) {
          continue;
        }
        const [cy, cm, cd] = cell.dateKey.split("-").map(Number);
        const cellDt = new Date(cy, cm - 1, cd);
        const diffDays = Math.round(
          (cellDt.getTime() - startDt.getTime()) / (24 * 60 * 60 * 1000)
        );
        if (diffDays <= 0) continue;

        if (t.recurrence === "daily") {
          addEntry(cell.dateKey, t);
        } else if (t.recurrence === "weekly" && diffDays % 7 === 0) {
          addEntry(cell.dateKey, t);
        } else if (t.recurrence === "monthly" && cd === sd) {
          addEntry(cell.dateKey, t);
        } else if (t.recurrence === "yearly" && cm === sm && cd === sd) {
          addEntry(cell.dateKey, t);
        }
      }
    }
    return map;
  }, [tasks, cells, today]);

  const selectedTasks = tasksByDate.get(selectedDate) || [];
  const unscheduledOpen = tasks.filter(
    (t) => !t.dueDate && t.status !== "completed" && !t.archived
  );

  const agendaDates = useMemo(() => {
    return Array.from(tasksByDate.keys()).sort();
  }, [tasksByDate]);

  const monthLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(new Date(cursor.year, cursor.month, 1));

  const shiftPeriod = (delta: number) => {
    if (mode === "month") {
      const dt = new Date(cursor.year, cursor.month + delta, 1);
      setCursor({ year: dt.getFullYear(), month: dt.getMonth() });
      return;
    }
    const next = addDaysKey(selectedDate, mode === "week" ? delta * 7 : delta);
    setSelectedDate(next);
    const [y, m] = next.split("-").map(Number);
    setCursor({ year: y, month: m - 1 });
  };

  const jumpToday = () => {
    const now = new Date();
    setCursor({ year: now.getFullYear(), month: now.getMonth() });
    setSelectedDate(today);
  };

  const handleAddForDay = async (e: FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim() || !defaultSpaceId) return;
    setBusy(true);
    try {
      await onAddTask({
        title: quickTitle.trim(),
        spaceId: defaultSpaceId,
        priority: "medium",
        dueDate: selectedDate,
      });
      setQuickTitle("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 16, marginTop: 20 }}>
      <div className="filter-bar" style={{ margin: 0 }}>
        <div className="segmented">
          {(["month", "week", "day", "agenda"] as CalMode[]).map((m) => (
            <button
              key={m}
              type="button"
              className={mode === m ? "active" : ""}
              onClick={() => setMode(m)}
              style={{ textTransform: "capitalize" }}
            >
              {m}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <button type="button" className="btn-secondary" onClick={jumpToday}>
            Today
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={() => shiftPeriod(-1)}
            aria-label="Previous period"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={() => shiftPeriod(1)}
            aria-label="Next period"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className="calendar-layout" style={{ marginTop: 0 }}>
        <div className="panel">
          <div className="calendar-header">
            <h2>
              <CalendarIcon size={16} />
              {mode === "day"
                ? formatShortDate(selectedDate) || selectedDate
                : monthLabel}
            </h2>
          </div>

          {mode === "month" && (
            <>
              <div className="calendar-weekdays">
                {WEEKDAYS.map((day) => (
                  <div className="calendar-weekday" key={day}>
                    {day}
                  </div>
                ))}
              </div>

              <div className="calendar-grid">
                {cells.map((cell) => {
                  const dayTasks = tasksByDate.get(cell.dateKey) || [];
                  const isToday = cell.dateKey === today;
                  const isSelected = cell.dateKey === selectedDate;
                  return (
                    <button
                      type="button"
                      key={cell.dateKey}
                      onClick={() => setSelectedDate(cell.dateKey)}
                      className={[
                        "calendar-cell",
                        !cell.inMonth ? "outside" : "",
                        isToday ? "today" : "",
                        isSelected ? "selected" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <span className="calendar-day-num">{cell.day}</span>
                      <div className="calendar-dots">
                        {dayTasks.slice(0, 2).map((t) => (
                          <span
                            key={t.id}
                            className={`calendar-mini-task ${
                              t.status === "completed" ? "done" : ""
                            } ${t.syncSource === "google" ? "is-google" : ""}`}
                          >
                            {t.title}
                          </span>
                        ))}
                        {dayTasks.length > 2 && (
                          <span className="calendar-more">
                            +{dayTasks.length - 2} more
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {mode === "week" && (
            <div className="week-grid">
              {weekDates.map((dk) => {
                const dayTasks = tasksByDate.get(dk) || [];
                const [y, m, d] = dk.split("-").map(Number);
                const weekday = new Intl.DateTimeFormat("en-US", {
                  weekday: "short",
                }).format(new Date(y, m - 1, d));
                return (
                  <button
                    type="button"
                    key={dk}
                    onClick={() => setSelectedDate(dk)}
                    className={`calendar-cell ${dk === today ? "today" : ""} ${
                      dk === selectedDate ? "selected" : ""
                    }`}
                    style={{ minHeight: 160 }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        width: "100%",
                        alignItems: "center",
                      }}
                    >
                      <span className="muted" style={{ fontSize: 11 }}>
                        {weekday}
                      </span>
                      <span className="calendar-day-num">{d}</span>
                    </div>
                    <div className="calendar-dots">
                      {dayTasks.slice(0, 4).map((t) => (
                        <span
                          key={t.id}
                          className={`calendar-mini-task ${
                            t.status === "completed" ? "done" : ""
                          } ${t.syncSource === "google" ? "is-google" : ""}`}
                        >
                          {t.scheduledTime ? `${t.scheduledTime} ` : ""}
                          {t.title}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {mode === "day" && (
            <div>
              {selectedTasks.length ? (
                <div className="task-list">
                  {selectedTasks
                    .slice()
                    .sort((a, b) =>
                      (a.scheduledTime || "99:99").localeCompare(
                        b.scheduledTime || "99:99"
                      )
                    )
                    .map((t) => (
                      <TaskRow
                        key={t.id}
                        task={t}
                        space={spaces.find((s) => s.id === t.spaceId)}
                        onToggle={onToggleTask}
                        onEdit={onEditTask}
                        onDelete={onDeleteTask}
                      />
                    ))}
                </div>
              ) : (
                <div className="empty-state">
                  <strong>Nothing scheduled for this day</strong>
                  <span>Add or pull tasks from the panel on the right.</span>
                </div>
              )}
            </div>
          )}

          {mode === "agenda" && (
            <div style={{ display: "grid", gap: 16 }}>
              {agendaDates.length ? (
                agendaDates.map((dk) => (
                  <div key={dk}>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: dk === today ? "var(--accent)" : "var(--muted)",
                        marginBottom: 8,
                      }}
                    >
                      {formatShortDate(dk) || dk} ({dk})
                    </div>
                    <div className="task-list">
                      {(tasksByDate.get(dk) || []).map((t) => (
                        <TaskRow
                          key={t.id}
                          task={t}
                          space={spaces.find((s) => s.id === t.spaceId)}
                          onToggle={onToggleTask}
                          onEdit={onEditTask}
                          onDelete={onDeleteTask}
                        />
                      ))}
                    </div>
                  </div>
                ))
              ) : (
                <div className="empty-state">
                  <strong>No scheduled agenda</strong>
                  <span>Schedule tasks to see them chronologically here.</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Day Panel */}
        <div className="stack-col">
          <div className="panel">
            <div className="panel-header">
              <h2>
                {formatShortDate(selectedDate) || selectedDate}
                <span className="count-chip">{selectedTasks.length}</span>
              </h2>
              <span className="muted" style={{ fontSize: 12 }}>
                {selectedDate}
              </span>
            </div>

            <form
              className="quick-add-main"
              onSubmit={handleAddForDay}
              style={{ marginBottom: 14 }}
            >
              <input
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder={`Schedule for ${formatShortDate(selectedDate) || selectedDate}…`}
                maxLength={280}
                disabled={!defaultSpaceId || busy}
              />
              <button
                type="submit"
                className="btn-primary-sm"
                disabled={!quickTitle.trim() || !defaultSpaceId || busy}
              >
                <Plus size={14} />
                Add
              </button>
            </form>

            {selectedTasks.length ? (
              <div className="task-list">
                {selectedTasks.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    space={spaces.find((s) => s.id === t.spaceId)}
                    onToggle={onToggleTask}
                    onEdit={onEditTask}
                    onDelete={onDeleteTask}
                  />
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <strong>No tasks scheduled</strong>
                <span>Add a task above or pull one from unscheduled below.</span>
              </div>
            )}
          </div>

          {unscheduledOpen.length > 0 && (
            <div className="panel">
              <div className="panel-header">
                <h2>
                  Unscheduled queue
                  <span className="count-chip">{unscheduledOpen.length}</span>
                </h2>
              </div>
              <div className="task-list">
                {unscheduledOpen.slice(0, 6).map((t) => (
                  <div className="task-row" key={t.id}>
                    <div className="task-main" onClick={() => onEditTask(t)}>
                      <span className="task-title">{t.title}</span>
                      <span className="task-subline">
                        {spaces.find((s) => s.id === t.spaceId)?.name || "Space"}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => onScheduleTask(t.id, selectedDate)}
                    >
                      Schedule
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

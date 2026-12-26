"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Link2,
  Plus,
  Repeat,
  Video,
} from "lucide-react";
import {
  addDaysKey,
  formatShortDate,
  getMonthGrid,
  getWeekDates,
  todayKey,
} from "@/lib/date-utils";
import {
  GoogleAccountStatus,
  Space,
  Task,
  TaskPriority,
} from "@/types/mono";
import { TaskRow } from "./task-row";

interface CalendarViewProps {
  tasks: Task[];
  spaces: Space[];
  defaultSpaceId: string;
  googleAccounts?: GoogleAccountStatus[];
  onAddTask: (payload: {
    title: string;
    spaceId: string;
    priority: TaskPriority;
    dueDate: string;
    scheduledTime?: string | null;
  }) => Promise<void>;
  onScheduleTask: (
    taskId: string,
    dueDate: string,
    scheduledTime?: string | null
  ) => Promise<void>;
  onToggleTask: (task: Task) => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
}

type CalMode = "day" | "week" | "month" | "agenda";

const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS_MINI = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const START_HOUR = 6;
const END_HOUR = 22;
const HOUR_HEIGHT = 58;
const HOURS = Array.from(
  { length: END_HOUR - START_HOUR + 1 },
  (_, i) => START_HOUR + i
);

function formatHourLabel(hour: number): string {
  const suffix = hour >= 12 ? "PM" : "AM";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12} ${suffix}`;
}

function formatTime12(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

function parseMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

function formatGmtOffset(): string {
  const offsetMin = -new Date().getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `GMT${sign}${h}` : `GMT${sign}${h}:${String(m).padStart(2, "0")}`;
}

export function CalendarView({
  tasks,
  spaces,
  defaultSpaceId,
  googleAccounts = [],
  onAddTask,
  onScheduleTask,
  onToggleTask,
  onEditTask,
  onDeleteTask,
}: CalendarViewProps) {
  const today = todayKey();
  const [mode, setMode] = useState<CalMode>("week");

  // Default to Daily view on phones so the schedule fits cleanly without horizontal scroll
  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setMode("day");
    }
  }, []);
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDate, setSelectedDate] = useState(today);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickSpaceId, setQuickSpaceId] = useState(defaultSpaceId);
  const [quickTime, setQuickTime] = useState("");
  const [quickPriority, setQuickPriority] = useState<TaskPriority>("medium");
  const [busy, setBusy] = useState(false);
  const [hiddenSpaceIds, setHiddenSpaceIds] = useState<Record<string, boolean>>({});
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    dateKey: string;
    slot: number | "allday" | "month";
  } | null>(null);
  const [nowMinutes, setNowMinutes] = useState(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });

  const quickInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!quickSpaceId && defaultSpaceId) {
      setQuickSpaceId(defaultSpaceId);
    }
  }, [defaultSpaceId, quickSpaceId]);

  useEffect(() => {
    const id = setInterval(() => {
      const d = new Date();
      setNowMinutes(d.getHours() * 60 + d.getMinutes());
    }, 60_000);
    return () => clearInterval(id);
  }, []);

  // Map each Space to its connected Google Calendar account (or Main account fallback)
  const accountBySpaceId = useMemo(() => {
    const map = new Map<string, GoogleAccountStatus>();
    const mainAcc = googleAccounts.find((a) => a.isMain) || null;
    for (const acc of googleAccounts) {
      const ids =
        Array.isArray(acc.spaceIds) && acc.spaceIds.length > 0
          ? acc.spaceIds
          : acc.spaceId
            ? [acc.spaceId]
            : [];
      for (const sid of ids) {
        map.set(sid, acc);
      }
    }
    if (mainAcc) {
      for (const sp of spaces) {
        if (!map.has(sp.id)) {
          map.set(sp.id, mainAcc);
        }
      }
    }
    return map;
  }, [googleAccounts, spaces]);

  const cells = useMemo(
    () => getMonthGrid(cursor.year, cursor.month),
    [cursor.year, cursor.month]
  );

  const weekDates = useMemo(() => getWeekDates(selectedDate), [selectedDate]);

  const visibleTasks = useMemo(
    () => tasks.filter((t) => !t.archived && !hiddenSpaceIds[t.spaceId]),
    [tasks, hiddenSpaceIds]
  );

  // Project tasks (including recurring tasks virtually) across both month grid and active week
  const tasksByDate = useMemo(() => {
    const map = new Map<string, Task[]>();
    const addEntry = (dateKey: string, task: Task) => {
      const list = map.get(dateKey) || [];
      if (!list.some((existing) => existing.id === task.id)) {
        list.push(task);
        map.set(dateKey, list);
      }
    };

    const candidateDateKeys = new Set<string>();
    for (const cell of cells) candidateDateKeys.add(cell.dateKey);
    for (const dk of weekDates) candidateDateKeys.add(dk);
    candidateDateKeys.add(selectedDate);
    const sortedCandidates = Array.from(candidateDateKeys).sort();

    for (const t of visibleTasks) {
      if (!t.dueDate) continue;
      const baseOverride = t.recurrenceOverrides?.[t.dueDate];
      if (!baseOverride?.cancelled) {
        addEntry(
          t.dueDate,
          baseOverride
            ? {
                ...t,
                scheduledTime:
                  baseOverride.time !== undefined
                    ? baseOverride.time
                    : t.scheduledTime,
                title: baseOverride.title || t.title,
              }
            : t
        );
      }

      if (
        !t.recurrence ||
        t.recurrence === "none" ||
        (t.status === "completed" && t.syncSource !== "google")
      ) {
        continue;
      }
      const [sy, sm, sd] = t.dueDate.split("-").map(Number);
      if (!sy || !sm || !sd) continue;
      const startDt = new Date(sy, sm - 1, sd);

      for (const dk of sortedCandidates) {
        if (dk <= t.dueDate) continue;
        if (t.recurrenceUntil && dk > t.recurrenceUntil) continue;
        const [cy, cm, cd] = dk.split("-").map(Number);
        const cellDt = new Date(cy, cm - 1, cd);
        const diffDays = Math.round(
          (cellDt.getTime() - startDt.getTime()) / (24 * 60 * 60 * 1000)
        );
        if (diffDays <= 0) continue;

        let matches = false;
        if (t.recurrence === "daily") {
          matches = true;
        } else if (t.recurrence === "weekly") {
          if (Array.isArray(t.recurrenceDays) && t.recurrenceDays.length > 0) {
            matches = t.recurrenceDays.includes(cellDt.getDay());
          } else if (diffDays % 7 === 0) {
            matches = true;
          }
        } else if (t.recurrence === "monthly" && cd === sd) {
          matches = true;
        } else if (t.recurrence === "yearly" && cm === sm && cd === sd) {
          matches = true;
        }

        if (matches) {
          const ov = t.recurrenceOverrides?.[dk];
          if (ov?.cancelled) continue;
          const projectedStatus =
            t.syncSource === "google" && t.status === "completed" && dk >= today
              ? "scheduled"
              : t.status;
          addEntry(
            dk,
            {
              ...t,
              status: projectedStatus,
              scheduledTime:
                ov && ov.time !== undefined ? ov.time : t.scheduledTime,
              title: ov?.title || t.title,
            }
          );
        }
      }
    }

    // Sort each day's tasks by scheduledTime
    for (const [k, list] of map.entries()) {
      list.sort((a, b) =>
        (a.scheduledTime || "99:99").localeCompare(b.scheduledTime || "99:99")
      );
      map.set(k, list);
    }
    return map;
  }, [visibleTasks, cells, weekDates, selectedDate]);

  const selectedTasks = tasksByDate.get(selectedDate) || [];
  const unscheduledOpen = useMemo(
    () =>
      visibleTasks.filter((t) => !t.dueDate && t.status !== "completed"),
    [visibleTasks]
  );

  const agendaDates = useMemo(
    () => Array.from(tasksByDate.keys()).sort(),
    [tasksByDate]
  );

  const monthLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(new Date(cursor.year, cursor.month, 1));

  const headerRangeLabel = useMemo(() => {
    if (mode === "month" || mode === "agenda") return monthLabel;
    if (mode === "day") {
      const [y, m, d] = selectedDate.split("-").map(Number);
      return new Intl.DateTimeFormat("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      }).format(new Date(y, m - 1, d));
    }
    const first = weekDates[0];
    const last = weekDates[6];
    const [fy, fm, fd] = first.split("-").map(Number);
    const [ly, lm, ld] = last.split("-").map(Number);
    const startFmt = new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
    }).format(new Date(fy, fm - 1, fd));
    if (fm === lm && fy === ly) {
      return `${startFmt} – ${ld}, ${ly}`;
    }
    const endFmt = new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(new Date(ly, lm - 1, ld));
    return `${startFmt} – ${endFmt}`;
  }, [mode, monthLabel, selectedDate, weekDates]);

  const selectDateAndSyncMonth = (dateKey: string) => {
    setSelectedDate(dateKey);
    const [y, m] = dateKey.split("-").map(Number);
    if (y && m) {
      setCursor({ year: y, month: m - 1 });
    }
  };

  const shiftPeriod = (delta: number) => {
    if (mode === "month") {
      const dt = new Date(cursor.year, cursor.month + delta, 1);
      setCursor({ year: dt.getFullYear(), month: dt.getMonth() });
      return;
    }
    const next = addDaysKey(selectedDate, mode === "week" ? delta * 7 : delta);
    selectDateAndSyncMonth(next);
  };

  const shiftMiniMonth = (delta: number) => {
    const dt = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: dt.getFullYear(), month: dt.getMonth() });
  };

  const jumpToday = () => {
    const now = new Date();
    setCursor({ year: now.getFullYear(), month: now.getMonth() });
    setSelectedDate(today);
  };

  const handleSlotClick = (dateKey: string, hour: number) => {
    selectDateAndSyncMonth(dateKey);
    setQuickTime(`${String(hour).padStart(2, "0")}:00`);
    setTimeout(() => {
      quickInputRef.current?.focus();
    }, 30);
  };

  const handleAddForDay = async (e: FormEvent) => {
    e.preventDefault();
    const targetSpace = quickSpaceId || defaultSpaceId;
    if (!quickTitle.trim() || !targetSpace) return;
    setBusy(true);
    try {
      await onAddTask({
        title: quickTitle.trim(),
        spaceId: targetSpace,
        priority: quickPriority,
        dueDate: selectedDate,
        scheduledTime: quickTime.trim() || null,
      });
      setQuickTitle("");
      setQuickTime("");
    } finally {
      setBusy(false);
    }
  };

  const toggleSpaceVisibility = (spaceId: string) => {
    setHiddenSpaceIds((prev) => ({
      ...prev,
      [spaceId]: !prev[spaceId],
    }));
  };

  const selectedQuickAccount = accountBySpaceId.get(quickSpaceId || defaultSpaceId);
  const gmtLabel = useMemo(() => formatGmtOffset(), []);

  // Compute current time indicator position
  const nowTopPx = useMemo(() => {
    const minFromStart = nowMinutes - START_HOUR * 60;
    if (minFromStart < 0 || nowMinutes > (END_HOUR + 1) * 60) return null;
    return (minFromStart / 60) * HOUR_HEIGHT;
  }, [nowMinutes]);

  const activeTimeGridDates = mode === "day" ? [selectedDate] : weekDates;

  const handleDragStartTask = (
    e: React.DragEvent,
    task: Task
  ) => {
    if (task.syncSource === "google") {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData("text/plain", task.id);
    e.dataTransfer.effectAllowed = "move";
    setDraggingTaskId(task.id);
  };

  const handleDragEndTask = () => {
    setDraggingTaskId(null);
    setDropTarget(null);
  };

  const handleDropOnSlot = async (
    e: React.DragEvent,
    dateKey: string,
    slot: number | "allday" | "month"
  ) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData("text/plain") || draggingTaskId;
    setDraggingTaskId(null);
    setDropTarget(null);
    if (!taskId) return;
    if (slot === "allday") {
      await onScheduleTask(taskId, dateKey, null);
    } else if (slot === "month") {
      await onScheduleTask(taskId, dateKey);
    } else {
      await onScheduleTask(
        taskId,
        dateKey,
        `${String(slot).padStart(2, "0")}:00`
      );
    }
  };

  const renderTimeGrid = (dates: string[]) => {
    const isSingleDay = dates.length === 1;
    const colTemplate = isSingleDay
      ? "54px minmax(0, 1fr)"
      : "54px repeat(7, minmax(92px, 1fr))";

    return (
      <div className="timegrid-wrap">
        <div className="timegrid-scroll">
          {/* Column Headers */}
          <div
            className="timegrid-head"
            style={{ gridTemplateColumns: colTemplate }}
          >
            <div className="timegrid-gmt">{gmtLabel}</div>
            {dates.map((dk) => {
              const [y, m, d] = dk.split("-").map(Number);
              const dt = new Date(y, m - 1, d);
              const wd = WEEKDAYS_SHORT[dt.getDay()];
              const isToday = dk === today;
              const isSelected = dk === selectedDate;
              return (
                <button
                  key={dk}
                  type="button"
                  onClick={() => selectDateAndSyncMonth(dk)}
                  className={[
                    "timegrid-day-head",
                    isToday ? "is-today" : "",
                    isSelected ? "is-selected" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <span className="timegrid-day-num">
                    {String(d).padStart(2, "0")}
                  </span>
                  <span className="timegrid-day-wd">{wd}</span>
                </button>
              );
            })}
          </div>

          {/* All-Day / Untimed Strip */}
          <div
            className="timegrid-allday"
            style={{ gridTemplateColumns: colTemplate }}
          >
            <div className="timegrid-allday-label">All day</div>
            {dates.map((dk) => {
              const untimed = (tasksByDate.get(dk) || []).filter(
                (t) => !t.scheduledTime
              );
              return (
                <div
                  key={dk}
                  className={[
                    "timegrid-allday-cell",
                    dk === selectedDate ? "is-selected" : "",
                    dropTarget?.dateKey === dk && dropTarget?.slot === "allday"
                      ? "is-drag-over"
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => selectDateAndSyncMonth(dk)}
                  onDragOver={(e) => {
                    if (!draggingTaskId) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    setDropTarget({ dateKey: dk, slot: "allday" });
                  }}
                  onDragLeave={() => {
                    if (
                      dropTarget?.dateKey === dk &&
                      dropTarget?.slot === "allday"
                    ) {
                      setDropTarget(null);
                    }
                  }}
                  onDrop={(e) => handleDropOnSlot(e, dk, "allday")}
                >
                  {untimed.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      draggable={t.syncSource !== "google"}
                      onDragStart={(e) => handleDragStartTask(e, t)}
                      onDragEnd={handleDragEndTask}
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditTask(t);
                      }}
                      className={[
                        "timegrid-allday-pill",
                        t.status === "completed" ? "is-done" : "",
                        t.syncSource === "google" ? "is-google" : "",
                        draggingTaskId === t.id ? "is-dragging" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      title={
                        t.syncSource === "google"
                          ? `${t.title} (synced from Google Calendar)`
                          : `${t.title} — drag to reschedule`
                      }
                    >
                      {t.recurrence && t.recurrence !== "none" && (
                        <Repeat size={10} style={{ flexShrink: 0 }} />
                      )}
                      <span>{t.title}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>

          {/* Hourly Grid Body */}
          <div
            className="timegrid-body"
            style={{ gridTemplateColumns: colTemplate }}
          >
            {/* Left Hour Axis */}
            <div className="timegrid-axis">
              {HOURS.map((h) => (
                <div
                  key={h}
                  className="timegrid-hour-label"
                  style={{ height: HOUR_HEIGHT }}
                >
                  <span>{formatHourLabel(h)}</span>
                </div>
              ))}
            </div>

            {/* Day Columns */}
            {dates.map((dk) => {
              const timedTasks = (tasksByDate.get(dk) || []).filter(
                (t) => Boolean(t.scheduledTime)
              );
              const isToday = dk === today;
              const isSelected = dk === selectedDate;

              return (
                <div
                  key={dk}
                  className={`timegrid-col ${
                    isSelected ? "is-selected" : ""
                  }`}
                  style={{ height: HOURS.length * HOUR_HEIGHT }}
                >
                  {/* Clickable & Droppable Hour Slots */}
                  {HOURS.map((h) => (
                    <button
                      key={h}
                      type="button"
                      className={`timegrid-slot ${
                        dropTarget?.dateKey === dk && dropTarget?.slot === h
                          ? "is-drag-over"
                          : ""
                      }`}
                      style={{ height: HOUR_HEIGHT }}
                      onClick={() => handleSlotClick(dk, h)}
                      onDragOver={(e) => {
                        if (!draggingTaskId) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        setDropTarget({ dateKey: dk, slot: h });
                      }}
                      onDragLeave={() => {
                        if (
                          dropTarget?.dateKey === dk &&
                          dropTarget?.slot === h
                        ) {
                          setDropTarget(null);
                        }
                      }}
                      onDrop={(e) => handleDropOnSlot(e, dk, h)}
                      aria-label={`Schedule task on ${dk} at ${formatHourLabel(h)}`}
                    />
                  ))}

                  {/* Live Current Time Line */}
                  {isToday && nowTopPx !== null && (
                    <div
                      className="timegrid-now-line"
                      style={{ top: nowTopPx }}
                    >
                      <span className="timegrid-now-dot" />
                    </div>
                  )}

                  {/* Positioned Event Cards (side-by-side lanes when overlapping) */}
                  {(() => {
                    const items = timedTasks
                      .map((t) => {
                        const mins = parseMinutes(t.scheduledTime);
                        if (mins === null) return null;
                        const clamped = Math.max(
                          START_HOUR * 60,
                          Math.min(END_HOUR * 60 + 30, mins)
                        );
                        return { task: t, start: clamped, end: clamped + 55 };
                      })
                      .filter(Boolean) as Array<{
                      task: Task;
                      start: number;
                      end: number;
                    }>;

                    // Assign non-overlapping side-by-side columns within each collision cluster
                    const layout: Array<{
                      task: Task;
                      start: number;
                      col: number;
                      totalCols: number;
                    }> = [];

                    let cluster: typeof items = [];
                    let clusterEnd = -1;

                    const flushCluster = () => {
                      if (!cluster.length) return;
                      const colEnds: number[] = [];
                      const placed: Array<{ task: Task; start: number; col: number }> = [];
                      for (const item of cluster) {
                        let assigned = colEnds.findIndex((endMin) => endMin <= item.start);
                        if (assigned === -1) {
                          assigned = colEnds.length;
                          colEnds.push(item.end);
                        } else {
                          colEnds[assigned] = item.end;
                        }
                        placed.push({ task: item.task, start: item.start, col: assigned });
                      }
                      const totalCols = Math.max(1, colEnds.length);
                      for (const p of placed) {
                        layout.push({ ...p, totalCols });
                      }
                      cluster = [];
                      clusterEnd = -1;
                    };

                    for (const item of items) {
                      if (cluster.length > 0 && item.start >= clusterEnd) {
                        flushCluster();
                      }
                      cluster.push(item);
                      clusterEnd = Math.max(clusterEnd, item.end);
                    }
                    flushCluster();

                    return layout.map(({ task: t, start, col, totalCols }) => {
                      const top = ((start - START_HOUR * 60) / 60) * HOUR_HEIGHT;
                      const widthPct = 100 / totalCols;
                      const leftPct = col * widthPct;
                      const spaceName = spaces.find((s) => s.id === t.spaceId)?.name;

                      return (
                        <div
                          key={t.id}
                          draggable={t.syncSource !== "google"}
                          onDragStart={(e) => handleDragStartTask(e, t)}
                          onDragEnd={handleDragEndTask}
                          className={[
                            "timegrid-event",
                            t.syncSource === "google" ? "is-google" : "is-mono",
                            t.status === "completed" ? "is-done" : "",
                            t.priority === "critical" ? "is-critical" : "",
                            draggingTaskId === t.id ? "is-dragging" : "",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          style={{
                            top: top + 2,
                            left: `calc(${leftPct}% + 3px)`,
                            width: `calc(${widthPct}% - 6px)`,
                            minHeight: HOUR_HEIGHT - 6,
                          }}
                          onClick={() => onEditTask(t)}
                          title={
                            t.syncSource === "google"
                              ? `${t.title} · ${formatTime12(t.scheduledTime || "")} (Google Calendar)`
                              : `${t.title} · ${formatTime12(t.scheduledTime || "")}${spaceName ? ` · ${spaceName}` : ""} — drag to reschedule`
                          }
                        >
                          <div className="timegrid-event-top">
                            <button
                              type="button"
                              className={`timegrid-event-check ${
                                t.status === "completed" ? "checked" : ""
                              }`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleTask(t);
                              }}
                              aria-label={
                                t.status === "completed"
                                  ? "Reopen task"
                                  : "Complete task"
                              }
                            >
                              {t.status === "completed" && <Check size={10} />}
                            </button>
                            <span className="timegrid-event-title">{t.title}</span>
                          </div>
                          <div className="timegrid-event-meta">
                            <span>{formatTime12(t.scheduledTime || "")}</span>
                            {totalCols === 1 && spaceName && <span>· {spaceName}</span>}
                            {t.recurrence && t.recurrence !== "none" && (
                              <Repeat size={10} style={{ flexShrink: 0 }} />
                            )}
                            {t.meetingUrl && (
                              <a
                                href={t.meetingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                title="Join meeting"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 3,
                                  marginLeft: "auto",
                                  padding: "1px 5px",
                                  borderRadius: 4,
                                  background: "rgba(0, 0, 0, 0.16)",
                                  color: "inherit",
                                  fontWeight: 700,
                                  flexShrink: 0,
                                }}
                              >
                                <Video size={10} />
                                {totalCols === 1 && <span>Meet</span>}
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="cal-page">
      {/* Top Calendar Control Strip */}
      <div className="cal-topbar">
        <div className="segmented" role="tablist" aria-label="Calendar view mode">
          {(
            [
              { id: "day", label: "Daily" },
              { id: "week", label: "Weekly" },
              { id: "month", label: "Monthly" },
              { id: "agenda", label: "Agenda" },
            ] as Array<{ id: CalMode; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={mode === item.id}
              className={mode === item.id ? "active" : ""}
              onClick={() => setMode(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="cal-topbar-right">
          <button type="button" className="btn-secondary" onClick={jumpToday}>
            Today
          </button>
          <div className="cal-nav-arrows">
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
          <button
            type="button"
            className="btn-primary-sm"
            onClick={() => {
              quickInputRef.current?.scrollIntoView({
                behavior: "smooth",
                block: "center",
              });
              quickInputRef.current?.focus();
            }}
          >
            <Plus size={14} />
            Add task
          </button>
        </div>
      </div>

      {/* Main 2-Column Calendar Workspace (Left Rail + Right Schedule) */}
      <div className="cal-shell">
        {/* LEFT RAIL */}
        <aside className="cal-rail">
          {/* 1. Mini Month Calendar */}
          <div className="panel mini-cal-card">
            <div className="mini-cal-head">
              <strong>{monthLabel}</strong>
              <div style={{ display: "flex", gap: 2 }}>
                <button
                  type="button"
                  className="btn-icon"
                  style={{ padding: 4 }}
                  onClick={() => shiftMiniMonth(-1)}
                  aria-label="Previous month"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  className="btn-icon"
                  style={{ padding: 4 }}
                  onClick={() => shiftMiniMonth(1)}
                  aria-label="Next month"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>

            <div className="mini-cal-weekdays">
              {WEEKDAYS_MINI.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>

            <div className="mini-cal-grid">
              {cells.map((cell) => {
                const count = (tasksByDate.get(cell.dateKey) || []).length;
                const isToday = cell.dateKey === today;
                const isSelected = cell.dateKey === selectedDate;
                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => selectDateAndSyncMonth(cell.dateKey)}
                    className={[
                      "mini-cal-day",
                      !cell.inMonth ? "is-outside" : "",
                      isToday ? "is-today" : "",
                      isSelected ? "is-selected" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <span>{cell.day}</span>
                    {count > 0 && <i className="mini-cal-dot" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Selected Date Panel + Synced Calendar Quick Add */}
          <div className="panel cal-day-card">
            <div className="panel-header" style={{ marginBottom: 10 }}>
              <h2>
                {formatShortDate(selectedDate) || selectedDate}
                <span className="count-chip">{selectedTasks.length}</span>
              </h2>
              <span className="muted" style={{ fontSize: 11.5, fontFamily: "var(--font-mono)" }}>
                {selectedDate}
              </span>
            </div>

            <form className="cal-quick-form" onSubmit={handleAddForDay}>
              <input
                ref={quickInputRef}
                className="input"
                style={{ padding: "9px 11px", fontSize: 13 }}
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder={`Add task for ${formatShortDate(selectedDate) || selectedDate}…`}
                maxLength={280}
                disabled={!defaultSpaceId || busy}
              />

              <div className="cal-quick-row">
                <select
                  className="select-pill"
                  style={{ flex: 1, minWidth: 0 }}
                  value={quickSpaceId || defaultSpaceId}
                  onChange={(e) => setQuickSpaceId(e.target.value)}
                  aria-label="Space or synced calendar"
                >
                  {spaces.map((s) => {
                    const linked = accountBySpaceId.get(s.id);
                    return (
                      <option key={s.id} value={s.id}>
                        {linked ? `${s.name} · ${linked.email}` : s.name}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="cal-quick-row">
                <label className="cal-time-pill" title="Optional scheduled time">
                  <Clock size={12} />
                  <input
                    type="time"
                    value={quickTime}
                    onChange={(e) => setQuickTime(e.target.value)}
                  />
                </label>

                <select
                  className="select-pill"
                  value={quickPriority}
                  onChange={(e) =>
                    setQuickPriority(e.target.value as TaskPriority)
                  }
                  aria-label="Priority"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>

                <button
                  type="submit"
                  className="btn-primary-sm"
                  style={{ padding: "7px 12px", marginLeft: "auto" }}
                  disabled={!quickTitle.trim() || !defaultSpaceId || busy}
                >
                  <Plus size={13} />
                  Add
                </button>
              </div>

              {selectedQuickAccount && (
                <div className="cal-sync-hint">
                  <Link2 size={11} />
                  <span>
                    Syncs with{" "}
                    <strong>{selectedQuickAccount.selectedCalendarName}</strong> (
                    {selectedQuickAccount.email})
                  </span>
                </div>
              )}
            </form>

            {/* Existing Tasks on Selected Date */}
            <div className="cal-day-tasks">
              {selectedTasks.length > 0 ? (
                selectedTasks.map((t) => {
                  const sp = spaces.find((s) => s.id === t.spaceId);
                  return (
                    <div
                      key={t.id}
                      className={`cal-day-item ${
                        t.status === "completed" ? "is-done" : ""
                      }`}
                    >
                      <button
                        type="button"
                        className={`check-btn ${
                          t.status === "completed" ? "checked" : ""
                        }`}
                        style={{ width: 18, height: 18 }}
                        onClick={() => onToggleTask(t)}
                        aria-label={
                          t.status === "completed"
                            ? "Reopen task"
                            : "Complete task"
                        }
                      >
                        {t.status === "completed" && <Check size={11} />}
                      </button>
                      <button
                        type="button"
                        className="cal-day-item-body"
                        onClick={() => onEditTask(t)}
                      >
                        <span className="cal-day-item-title">{t.title}</span>
                        <span className="cal-day-item-sub">
                          {t.scheduledTime ? formatTime12(t.scheduledTime) : "All day"}
                          {sp ? ` · ${sp.name}` : ""}
                          {t.syncSource === "google" ? " · Google" : ""}
                        </span>
                      </button>
                      {t.meetingUrl && (
                        <a
                          href={t.meetingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-secondary"
                          style={{ padding: "4px 7px", fontSize: 11, flexShrink: 0 }}
                          title="Join Google Meet"
                        >
                          <Video size={12} />
                          Meet
                        </a>
                      )}
                    </div>
                  );
                })
              ) : (
                <p className="muted" style={{ fontSize: 12.5, padding: "6px 2px" }}>
                  No tasks scheduled on this date yet. Add one above or click any
                  time slot.
                </p>
              )}
            </div>
          </div>

          {/* 3. Spaces & Synced Calendars Checklist */}
          <div className="panel cal-spaces-card">
            <div className="panel-header" style={{ marginBottom: 10 }}>
              <h2>Calendars & Spaces</h2>
              <span className="count-chip">{spaces.length}</span>
            </div>
            <div className="cal-space-list">
              {spaces.map((sp) => {
                const isVisible = !hiddenSpaceIds[sp.id];
                const linked = accountBySpaceId.get(sp.id);
                const openCount = tasks.filter(
                  (t) =>
                    !t.archived &&
                    t.spaceId === sp.id &&
                    t.status !== "completed" &&
                    Boolean(t.dueDate)
                ).length;

                return (
                  <label key={sp.id} className="cal-space-row">
                    <input
                      type="checkbox"
                      checked={isVisible}
                      onChange={() => toggleSpaceVisibility(sp.id)}
                    />
                    <div className="cal-space-meta">
                      <span className="cal-space-name">{sp.name}</span>
                      {linked && (
                        <span className="cal-space-email">{linked.email}</span>
                      )}
                    </div>
                    <span className="count-chip">{openCount}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* 4. Unscheduled Queue (if any) */}
          {unscheduledOpen.length > 0 && (
            <div className="panel">
              <div className="panel-header" style={{ marginBottom: 10 }}>
                <h2>
                  Unscheduled
                  <span className="count-chip">{unscheduledOpen.length}</span>
                </h2>
              </div>
              <div className="task-list">
                {unscheduledOpen.slice(0, 6).map((t) => (
                  <div
                    key={t.id}
                    className="cal-day-item"
                    style={{ justifyContent: "space-between" }}
                  >
                    <button
                      type="button"
                      className="cal-day-item-body"
                      onClick={() => onEditTask(t)}
                    >
                      <span className="cal-day-item-title">{t.title}</span>
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "4px 8px", fontSize: 11 }}
                      onClick={() => onScheduleTask(t.id, selectedDate)}
                    >
                      + {formatShortDate(selectedDate) || selectedDate}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* RIGHT MAIN SCHEDULE PANEL */}
        <section className="panel cal-main-panel">
          <div className="cal-main-header">
            <h2>
              <CalendarIcon size={16} />
              {headerRangeLabel}
            </h2>
            <span className="muted" style={{ fontSize: 12 }}>
              {mode === "week" || mode === "day"
                ? "Click a slot to schedule · Drag MONO tasks to reschedule"
                : `${selectedTasks.length} on ${formatShortDate(selectedDate) || selectedDate}`}
            </span>
          </div>

          {(mode === "week" || mode === "day") &&
            renderTimeGrid(activeTimeGridDates)}

          {mode === "month" && (
            <>
              <div className="calendar-weekdays">
                {WEEKDAYS_SHORT.map((day) => (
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
                      onClick={() => selectDateAndSyncMonth(cell.dateKey)}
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
                        {dayTasks.slice(0, 3).map((t) => (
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
                        {dayTasks.length > 3 && (
                          <span className="calendar-more">
                            +{dayTasks.length - 3} more
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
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
                        color: dk === today ? "var(--accent-text)" : "var(--muted)",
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
        </section>
      </div>
    </div>
  );
}

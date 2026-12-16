"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Columns3,
  Flame,
  ListTodo,
  PlayCircle,
  Plus,
  Search,
  X,
} from "lucide-react";
import {
  addDaysKey,
  getUpcomingBucket,
  isTaskOverdue,
  todayKey,
  UpcomingBucket,
} from "@/lib/date-utils";
import {
  PRIORITY_LABELS,
  Space,
  TASK_PRIORITIES,
  Task,
  TaskPriority,
  TaskStatus,
} from "@/types/mono";
import { TaskRow } from "./task-row";

export type TasksTab =
  | "upcoming"
  | "board"
  | "priority"
  | "overdue"
  | "ongoing"
  | "completed"
  | "all";

interface TasksViewProps {
  tasks: Task[];
  spaces: Space[];
  defaultSpaceId: string;
  defaultPriority?: TaskPriority;
  initialTab?: TasksTab;
  onAddTask: (payload: {
    title: string;
    notes?: string;
    spaceId: string;
    priority: TaskPriority;
    dueDate: string | null;
    scheduledTime?: string | null;
    deadline?: string | null;
  }) => Promise<void>;
  onToggleTask: (task: Task) => void;
  onChangeStatus?: (task: Task, status: TaskStatus) => Promise<void>;
  onEditTask: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
  onToggleStar?: (task: Task) => void;
  onScheduleTask: (
    taskId: string,
    dueDate: string,
    scheduledTime?: string | null
  ) => Promise<void>;
}

const UPCOMING_LABELS: Record<UpcomingBucket, string> = {
  overdue: "Overdue",
  today: "Today",
  tomorrow: "Tomorrow",
  week: "Next 7 days",
  later: "Later",
  unscheduled: "Unscheduled",
};

const UPCOMING_ORDER: UpcomingBucket[] = [
  "overdue",
  "today",
  "tomorrow",
  "week",
  "later",
  "unscheduled",
];

function sortUpcomingFirst(list: Task[], today: string): Task[] {
  const rank = (t: Task): [number, string, string] => {
    if (t.status === "completed") {
      return [3, t.dueDate || "", t.scheduledTime || "99:99"];
    }
    if (t.dueDate && t.dueDate >= today) {
      return [0, t.dueDate, t.scheduledTime || "99:99"];
    }
    if (t.dueDate && t.dueDate < today) {
      return [1, t.dueDate, t.scheduledTime || "99:99"];
    }
    return [2, "9999-99-99", "99:99"];
  };

  return list.slice().sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    if (ra[0] !== rb[0]) return ra[0] - rb[0];
    if (ra[0] === 3) {
      return (b.dueDate || "").localeCompare(a.dueDate || "");
    }
    if (ra[1] !== rb[1]) return ra[1].localeCompare(rb[1]);
    return ra[2].localeCompare(rb[2]);
  });
}

export function TasksView({
  tasks,
  spaces,
  defaultSpaceId,
  defaultPriority = "medium",
  initialTab = "upcoming",
  onAddTask,
  onToggleTask,
  onChangeStatus,
  onEditTask,
  onDeleteTask,
  onToggleStar,
  onScheduleTask,
}: TasksViewProps) {
  const today = todayKey();
  const tomorrow = addDaysKey(today, 1);

  const [tab, setTab] = useState<TasksTab>(initialTab);
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dropCol, setDropCol] = useState<"todo" | "in_progress" | "completed" | null>(
    null
  );
  const [showCompletedInGrouped, setShowCompletedInGrouped] = useState(false);
  const [queryText, setQueryText] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [spaceFilter, setSpaceFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState<"all" | TaskPriority>(
    "all"
  );

  // Add Task Modal state
  const [addOpen, setAddOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [newSpaceId, setNewSpaceId] = useState(defaultSpaceId);
  const [newPriority, setNewPriority] = useState<TaskPriority>(defaultPriority);
  const [newDate, setNewDate] = useState(today);
  const [newTime, setNewTime] = useState("");
  const [newDeadline, setNewDeadline] = useState("");
  const [adding, setAdding] = useState(false);

  const openAddModal = () => {
    setNewTitle("");
    setNewNotes("");
    setNewSpaceId(spaceFilter !== "all" ? spaceFilter : defaultSpaceId || spaces[0]?.id || "");
    setNewPriority(priorityFilter !== "all" ? priorityFilter : defaultPriority);
    setNewDate(dateFilter || today);
    setNewTime("");
    setNewDeadline("");
    setAddOpen(true);
  };

  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    const targetSpace = newSpaceId || defaultSpaceId || spaces[0]?.id;
    if (!newTitle.trim() || !targetSpace) return;
    setAdding(true);
    try {
      await onAddTask({
        title: newTitle.trim(),
        notes: newNotes.trim() || undefined,
        spaceId: targetSpace,
        priority: newPriority,
        dueDate: newDate || null,
        scheduledTime: newTime || null,
        deadline: newDeadline || null,
      });
      setAddOpen(false);
    } finally {
      setAdding(false);
    }
  };

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Apply search, date, space, and priority filters
  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return tasks.filter((t) => {
      if (t.archived) return false;
      if (q) {
        const matchTitle = t.title.toLowerCase().includes(q);
        const matchNotes = (t.notes || "").toLowerCase().includes(q);
        if (!matchTitle && !matchNotes) return false;
      }
      if (dateFilter) {
        const matchesDue = t.dueDate === dateFilter;
        const matchesDeadline = t.deadline === dateFilter;
        if (!matchesDue && !matchesDeadline) return false;
      }
      if (spaceFilter !== "all" && t.spaceId !== spaceFilter) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      return true;
    });
  }, [tasks, queryText, dateFilter, spaceFilter, priorityFilter]);

  const counts = useMemo(() => {
    const open = filtered.filter((t) => t.status !== "completed");
    const overdue = open.filter((t) => isTaskOverdue(t));
    const ongoing = filtered.filter((t) => t.status === "in_progress");
    const completed = filtered.filter((t) => t.status === "completed");
    return {
      open: open.length,
      overdue: overdue.length,
      ongoing: ongoing.length,
      completed: completed.length,
      all: filtered.length,
    };
  }, [filtered]);

  const hasActiveFilters = Boolean(
    queryText.trim() ||
      dateFilter ||
      spaceFilter !== "all" ||
      priorityFilter !== "all"
  );

  const clearFilters = () => {
    setQueryText("");
    setDateFilter("");
    setSpaceFilter("all");
    setPriorityFilter("all");
  };

  const groupedSource = useMemo(
    () =>
      filtered.filter((t) =>
        showCompletedInGrouped ? true : t.status !== "completed"
      ),
    [filtered, showCompletedInGrouped]
  );

  const overdueList = useMemo(
    () =>
      sortUpcomingFirst(
        filtered.filter((t) => isTaskOverdue(t)),
        today
      ),
    [filtered, today]
  );

  const ongoingList = useMemo(
    () =>
      sortUpcomingFirst(
        filtered.filter((t) => t.status === "in_progress"),
        today
      ),
    [filtered, today]
  );

  const completedList = useMemo(
    () =>
      filtered
        .filter((t) => t.status === "completed")
        .slice()
        .sort((a, b) => (b.dueDate || "").localeCompare(a.dueDate || "")),
    [filtered]
  );

  const allList = useMemo(
    () => sortUpcomingFirst(filtered, today),
    [filtered, today]
  );

  const tabItems: Array<{
    id: TasksTab;
    label: string;
    icon: typeof Clock;
    count?: number;
  }> = [
    { id: "upcoming", label: "Upcoming", icon: Clock, count: counts.open },
    { id: "board", label: "Board", icon: Columns3 },
    { id: "priority", label: "By Priority", icon: Flame },
    { id: "overdue", label: "Overdue", icon: AlertTriangle, count: counts.overdue },
    { id: "ongoing", label: "Ongoing", icon: PlayCircle, count: counts.ongoing },
    { id: "completed", label: "Completed", icon: CheckCircle2, count: counts.completed },
    { id: "all", label: "All", icon: ListTodo, count: counts.all },
  ];

  const moveToBoardCol = async (
    task: Task,
    col: "todo" | "in_progress" | "completed"
  ) => {
    const nextStatus: TaskStatus =
      col === "todo" ? (task.dueDate ? "scheduled" : "upcoming") : col;
    if (task.status === nextStatus) return;
    if (onChangeStatus) {
      await onChangeStatus(task, nextStatus);
    } else if (col === "completed" || task.status === "completed") {
      onToggleTask(task);
    }
  };

  return (
    <div style={{ display: "grid", gap: 16, marginTop: 18 }}>
      {/* Unified Search & Multi-Filter Bar */}
      <div className="panel" style={{ padding: 14, display: "grid", gap: 12 }}>
        <div className="tasks-filter-row">
          <div className="tasks-search-wrap">
            <Search size={14} />
            <input
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search tasks by title or notes…"
              aria-label="Search tasks"
            />
            {queryText && (
              <button
                type="button"
                className="search-clear"
                onClick={() => setQueryText("")}
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <label className="date-field-pill" title="Filter by scheduled date or deadline">
            <Calendar size={12} />
            <span>Date</span>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
            />
            {dateFilter && (
              <button
                type="button"
                className="btn-icon"
                style={{ padding: 2 }}
                onClick={(e) => {
                  e.preventDefault();
                  setDateFilter("");
                }}
                aria-label="Clear date filter"
              >
                <X size={12} />
              </button>
            )}
          </label>

          <select
            className="select-pill"
            value={spaceFilter}
            onChange={(e) => setSpaceFilter(e.target.value)}
            aria-label="Filter by space"
          >
            <option value="all">All spaces</option>
            {spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            className="select-pill"
            value={priorityFilter}
            onChange={(e) =>
              setPriorityFilter(e.target.value as "all" | TaskPriority)
            }
            aria-label="Filter by priority"
          >
            <option value="all">All priorities</option>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABELS[p]}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: "6px 10px", fontSize: 12 }}
              onClick={clearFilters}
            >
              <X size={12} />
              Clear filters
            </button>
          )}

          <button
            type="button"
            className="btn-primary-sm"
            style={{ marginLeft: "auto" }}
            onClick={openAddModal}
          >
            <Plus size={14} />
            Add task
          </button>
        </div>

        {/* View / Group Tabs */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <div className="segmented" style={{ flexWrap: "wrap" }}>
            {tabItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={tab === item.id ? "active" : ""}
                  onClick={() => setTab(item.id)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Icon size={13} />
                  <span>{item.label}</span>
                  {typeof item.count === "number" && item.count > 0 && (
                    <span
                      style={{
                        fontFamily: "var(--font-mono)",
                        fontSize: 10.5,
                        opacity: 0.75,
                      }}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {(tab === "upcoming" || tab === "priority") && (
            <div className="segmented">
              <button
                type="button"
                className={!showCompletedInGrouped ? "active" : ""}
                onClick={() => setShowCompletedInGrouped(false)}
              >
                Open only
              </button>
              <button
                type="button"
                className={showCompletedInGrouped ? "active" : ""}
                onClick={() => setShowCompletedInGrouped(true)}
              >
                Include completed
              </button>
            </div>
          )}
        </div>
      </div>

      {/* TAB: KANBAN BOARD */}
      {tab === "board" && (() => {
        const todoTasks = sortUpcomingFirst(
          filtered.filter(
            (t) => t.status === "upcoming" || t.status === "scheduled"
          ),
          today
        );
        const cols: Array<{
          id: "todo" | "in_progress" | "completed";
          label: string;
          items: Task[];
        }> = [
          { id: "todo", label: "To Do", items: todoTasks },
          { id: "in_progress", label: "In Progress", items: ongoingList },
          { id: "completed", label: "Completed", items: completedList.slice(0, 25) },
        ];
        return (
          <div className="kanban-board">
            {cols.map((col) => (
              <div
                key={col.id}
                className={`kanban-col ${dropCol === col.id ? "is-drop-target" : ""}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dropCol !== col.id) setDropCol(col.id);
                }}
                onDragLeave={() => {
                  if (dropCol === col.id) setDropCol(null);
                }}
                onDrop={async (e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData("text/plain") || dragTaskId;
                  setDropCol(null);
                  setDragTaskId(null);
                  const found = filtered.find((t) => t.id === id);
                  if (found) await moveToBoardCol(found, col.id);
                }}
              >
                <div className="kanban-col-head">
                  <strong>{col.label}</strong>
                  <span className="count-chip">{col.items.length}</span>
                </div>
                <div className="kanban-col-body">
                  {col.items.length === 0 ? (
                    <div className="kanban-empty muted">
                      Drop tasks here
                    </div>
                  ) : (
                    col.items.map((t) => {
                      const sp = spaces.find((s) => s.id === t.spaceId);
                      const overdue = isTaskOverdue(t);
                      return (
                        <div
                          key={t.id}
                          className={`kanban-card ${
                            t.status === "completed" ? "is-done" : ""
                          }`}
                          draggable
                          onDragStart={(e) => {
                            setDragTaskId(t.id);
                            e.dataTransfer.setData("text/plain", t.id);
                          }}
                          onDragEnd={() => {
                            setDragTaskId(null);
                            setDropCol(null);
                          }}
                          onClick={() => onEditTask(t)}
                        >
                          <div className="kanban-card-title">{t.title}</div>
                          <div className="kanban-card-meta">
                            <span className={`pill priority-${t.priority}`}>
                              {PRIORITY_LABELS[t.priority]}
                            </span>
                            {sp && <span className="muted">{sp.name}</span>}
                            {t.dueDate && (
                              <span
                                style={{
                                  color: overdue ? "var(--danger)" : "var(--muted)",
                                }}
                              >
                                {t.dueDate === today ? "Today" : t.dueDate}
                                {t.scheduledTime ? ` · ${t.scheduledTime}` : ""}
                              </span>
                            )}
                          </div>
                          <div
                            className="kanban-card-actions"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {col.id !== "todo" && (
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ padding: "3px 7px", fontSize: 10.5 }}
                                onClick={() => moveToBoardCol(t, "todo")}
                              >
                                To Do
                              </button>
                            )}
                            {col.id !== "in_progress" && (
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ padding: "3px 7px", fontSize: 10.5 }}
                                onClick={() => moveToBoardCol(t, "in_progress")}
                              >
                                Start
                              </button>
                            )}
                            {col.id !== "completed" && (
                              <button
                                type="button"
                                className="btn-primary-sm"
                                style={{ padding: "3px 8px", fontSize: 10.5 }}
                                onClick={() => moveToBoardCol(t, "completed")}
                              >
                                Done
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ))}
          </div>
        );
      })()}

      {/* TAB: UPCOMING (Grouped by Date Buckets) */}
      {tab === "upcoming" && (
        <div className="stack-col">
          {UPCOMING_ORDER.map((bucket) => {
            const list = sortUpcomingFirst(
              groupedSource.filter(
                (t) => getUpcomingBucket(t.dueDate) === bucket
              ),
              today
            );
            if (list.length === 0 && (bucket === "overdue" || dateFilter)) {
              return null;
            }
            return (
              <div className="panel" key={bucket}>
                <div className="panel-header">
                  <h2>
                    {UPCOMING_LABELS[bucket]}
                    <span className="count-chip">{list.length}</span>
                  </h2>
                </div>
                {list.length ? (
                  <div className="task-list">
                    {list.map((t) => (
                      <TaskRow
                        key={t.id}
                        task={t}
                        space={spaces.find((s) => s.id === t.spaceId)}
                        onToggle={onToggleTask}
                        onEdit={onEditTask}
                        onDelete={onDeleteTask}
                        onToggleStar={onToggleStar}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="muted" style={{ fontSize: 13 }}>
                    Nothing in {UPCOMING_LABELS[bucket].toLowerCase()}.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* TAB: BY PRIORITY */}
      {tab === "priority" && (
        <div className="stack-col">
          {TASK_PRIORITIES.map((priority) => {
            const list = sortUpcomingFirst(
              groupedSource.filter((t) => t.priority === priority),
              today
            );
            if (priorityFilter !== "all" && priorityFilter !== priority) {
              return null;
            }
            return (
              <div className="panel" key={priority}>
                <div className="panel-header">
                  <h2>
                    <span className={`pill priority-${priority}`}>
                      {PRIORITY_LABELS[priority]}
                    </span>
                    <span className="count-chip">{list.length}</span>
                  </h2>
                </div>
                {list.length ? (
                  <div className="task-list">
                    {list.map((t) => (
                      <TaskRow
                        key={t.id}
                        task={t}
                        space={spaces.find((s) => s.id === t.spaceId)}
                        onToggle={onToggleTask}
                        onEdit={onEditTask}
                        onDelete={onDeleteTask}
                        onToggleStar={onToggleStar}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="muted" style={{ fontSize: 13 }}>
                    No {PRIORITY_LABELS[priority].toLowerCase()} priority tasks.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* TAB: OVERDUE */}
      {tab === "overdue" && (
        <div className="panel">
          <div className="panel-header">
            <h2>
              <AlertTriangle size={16} style={{ color: "var(--danger)" }} />
              Overdue tasks
              <span className="count-chip">{overdueList.length}</span>
            </h2>
          </div>

          {overdueList.length ? (
            <div className="task-list">
              {overdueList.map((t) => (
                <div key={t.id} style={{ display: "grid", gap: 6 }}>
                  <TaskRow
                    task={t}
                    space={spaces.find((s) => s.id === t.spaceId)}
                    onToggle={onToggleTask}
                    onEdit={onEditTask}
                    onDelete={onDeleteTask}
                    onToggleStar={onToggleStar}
                  />
                  <div style={{ display: "flex", gap: 6, paddingLeft: 32 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "4px 10px", fontSize: 11.5 }}
                      onClick={() => onScheduleTask(t.id, today)}
                    >
                      Reschedule to today
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "4px 10px", fontSize: 11.5 }}
                      onClick={() => onScheduleTask(t.id, tomorrow)}
                    >
                      Snooze to tomorrow
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <strong>Zero overdue tasks</strong>
              <span>You’re on top of every deadline and schedule.</span>
            </div>
          )}
        </div>
      )}

      {/* TAB: ONGOING */}
      {tab === "ongoing" && (
        <div className="panel">
          <div className="panel-header">
            <h2>
              <PlayCircle size={16} style={{ color: "var(--info)" }} />
              Ongoing tasks
              <span className="count-chip">{ongoingList.length}</span>
            </h2>
          </div>

          {ongoingList.length ? (
            <div className="task-list">
              {ongoingList.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  space={spaces.find((s) => s.id === t.spaceId)}
                  onToggle={onToggleTask}
                  onEdit={onEditTask}
                  onDelete={onDeleteTask}
                  onToggleStar={onToggleStar}
                />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <strong>No ongoing tasks right now</strong>
              <span>
                Open any task and set its status to &ldquo;In Progress&rdquo; to
                track active work here.
              </span>
            </div>
          )}
        </div>
      )}

      {/* TAB: COMPLETED */}
      {tab === "completed" && (
        <div className="panel">
          <div className="panel-header">
            <h2>
              <CheckCircle2 size={16} style={{ color: "var(--accent-text)" }} />
              Completed tasks
              <span className="count-chip">{completedList.length}</span>
            </h2>
          </div>

          {completedList.length ? (
            <div className="task-list">
              {completedList.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  space={spaces.find((s) => s.id === t.spaceId)}
                  onToggle={onToggleTask}
                  onEdit={onEditTask}
                  onDelete={onDeleteTask}
                  onToggleStar={onToggleStar}
                />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <strong>No completed tasks match</strong>
              <span>Completed tasks will appear here for review.</span>
            </div>
          )}
        </div>
      )}

      {/* TAB: ALL */}
      {tab === "all" && (
        <div className="panel">
          <div className="panel-header">
            <h2>
              All tasks
              <span className="count-chip">{allList.length}</span>
            </h2>
          </div>

          {allList.length ? (
            <div className="task-list">
              {allList.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  space={spaces.find((s) => s.id === t.spaceId)}
                  onToggle={onToggleTask}
                  onEdit={onEditTask}
                  onDelete={onDeleteTask}
                  onToggleStar={onToggleStar}
                />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <strong>No matching tasks</strong>
              <span>Try clearing a filter or adjusting your search.</span>
            </div>
          )}
        </div>
      )}

      {/* Add Task Modal */}
      {addOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Add task"
          onClick={(e) => {
            if (e.target === e.currentTarget && !adding) setAddOpen(false);
          }}
        >
          <form
            className="modal-card"
            onSubmit={handleCreateTask}
            style={{ display: "grid", gap: 14 }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
              }}
            >
              <h2 style={{ margin: 0, fontSize: 17 }}>New task</h2>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setAddOpen(false)}
                disabled={adding}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="tasks-new-title">Title</label>
              <input
                id="tasks-new-title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="What needs to be done?"
                maxLength={280}
                autoFocus
                required
              />
            </div>

            <div className="drawer-grid-2">
              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="tasks-new-space">Space</label>
                <select
                  id="tasks-new-space"
                  value={newSpaceId}
                  onChange={(e) => setNewSpaceId(e.target.value)}
                >
                  {spaces.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="tasks-new-priority">Priority</label>
                <select
                  id="tasks-new-priority"
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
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
                <label htmlFor="tasks-new-date">Scheduled date</label>
                <input
                  id="tasks-new-date"
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                />
              </div>

              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="tasks-new-time">Time (optional)</label>
                <input
                  id="tasks-new-time"
                  type="time"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                />
              </div>
            </div>

            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="tasks-new-deadline">Deadline (optional)</label>
              <input
                id="tasks-new-deadline"
                type="date"
                value={newDeadline}
                onChange={(e) => setNewDeadline(e.target.value)}
              />
            </div>

            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="tasks-new-notes">Notes (optional)</label>
              <textarea
                id="tasks-new-notes"
                rows={2}
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Extra details or links…"
                maxLength={2000}
              />
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 8,
                marginTop: 4,
              }}
            >
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setAddOpen(false)}
                disabled={adding}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn-primary-sm"
                disabled={adding || !newTitle.trim()}
              >
                <Plus size={14} />
                {adding ? "Adding…" : "Add task"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

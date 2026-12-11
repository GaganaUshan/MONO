"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Flame,
  ListTodo,
  PlayCircle,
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
} from "@/types/mono";
import { TaskRow } from "./task-row";

export type TasksTab =
  | "upcoming"
  | "priority"
  | "overdue"
  | "ongoing"
  | "completed"
  | "all";

interface TasksViewProps {
  tasks: Task[];
  spaces: Space[];
  initialTab?: TasksTab;
  onToggleTask: (task: Task) => void;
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
  initialTab = "upcoming",
  onToggleTask,
  onEditTask,
  onDeleteTask,
  onToggleStar,
  onScheduleTask,
}: TasksViewProps) {
  const today = todayKey();
  const tomorrow = addDaysKey(today, 1);

  const [tab, setTab] = useState<TasksTab>(initialTab);
  const [showCompletedInGrouped, setShowCompletedInGrouped] = useState(false);
  const [queryText, setQueryText] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [spaceFilter, setSpaceFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState<"all" | TaskPriority>(
    "all"
  );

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
    { id: "priority", label: "By Priority", icon: Flame },
    { id: "overdue", label: "Overdue", icon: AlertTriangle, count: counts.overdue },
    { id: "ongoing", label: "Ongoing", icon: PlayCircle, count: counts.ongoing },
    { id: "completed", label: "Completed", icon: CheckCircle2, count: counts.completed },
    { id: "all", label: "All", icon: ListTodo, count: counts.all },
  ];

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
    </div>
  );
}

"use client";

import { useMemo } from "react";
import { BarChart3, CheckCircle2, Flame, TrendingUp } from "lucide-react";
import { addDaysKey, isTaskOverdue, timestampToIso, todayKey } from "@/lib/date-utils";
import { PRIORITY_LABELS, Space, TASK_PRIORITIES, Task } from "@/types/mono";

interface InsightsViewProps {
  tasks: Task[];
  spaces: Space[];
}

export function InsightsView({ tasks, spaces }: InsightsViewProps) {
  const today = todayKey();

  const metrics = useMemo(() => {
    const activeTasks = tasks.filter((t) => !t.archived);
    const completed = activeTasks.filter((t) => t.status === "completed");
    const open = activeTasks.filter((t) => t.status !== "completed");
    const overdue = open.filter((t) => isTaskOverdue(t));

    const completionRate = activeTasks.length
      ? Math.round((completed.length / activeTasks.length) * 100)
      : 0;

    // Last 7 days trend
    const last7Days = Array.from({ length: 7 }, (_, idx) => {
      const dateKey = addDaysKey(today, idx - 6);
      const scheduled = activeTasks.filter((t) => t.dueDate === dateKey).length;
      const done = completed.filter((t) => {
        const iso = timestampToIso(t.completedAt);
        return (iso ? iso.slice(0, 10) : t.dueDate) === dateKey;
      }).length;
      const [y, m, d] = dateKey.split("-").map(Number);
      const label = new Intl.DateTimeFormat("en-US", {
        weekday: "short",
      }).format(new Date(y, m - 1, d));
      return { dateKey, label, scheduled, done };
    });

    const maxBar = Math.max(
      1,
      ...last7Days.flatMap((d) => [d.scheduled, d.done])
    );

    const bySpace = spaces.map((s) => {
      const list = activeTasks.filter((t) => t.spaceId === s.id);
      const done = list.filter((t) => t.status === "completed").length;
      return {
        id: s.id,
        name: s.name,
        total: list.length,
        done,
        pct: list.length ? Math.round((done / list.length) * 100) : 0,
      };
    });

    const byPriority = TASK_PRIORITIES.map((p) => {
      const list = activeTasks.filter((t) => t.priority === p);
      const done = list.filter((t) => t.status === "completed").length;
      return {
        priority: p,
        label: PRIORITY_LABELS[p],
        total: list.length,
        done,
        open: list.length - done,
      };
    });

    // Productive weekday breakdown
    const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const weekdayCounts = new Array(7).fill(0) as number[];
    for (const t of completed) {
      const iso = timestampToIso(t.completedAt) || t.dueDate;
      if (!iso) continue;
      const dt = new Date(iso);
      if (!Number.isNaN(dt.getTime())) weekdayCounts[dt.getDay()]++;
    }
    const maxWeekday = Math.max(1, ...weekdayCounts);

    return {
      total: activeTasks.length,
      completedCount: completed.length,
      openCount: open.length,
      overdueCount: overdue.length,
      completionRate,
      last7Days,
      maxBar,
      bySpace,
      byPriority,
      weekdays,
      weekdayCounts,
      maxWeekday,
    };
  }, [tasks, spaces, today]);

  return (
    <div style={{ display: "grid", gap: 20, marginTop: 22 }}>
      <div className="insights-kpi-row">
        <div className="stat accent">
          <strong>{metrics.completionRate}%</strong>
          <span>Overall completion rate</span>
        </div>
        <div className="stat">
          <strong>{metrics.completedCount}</strong>
          <span>Completed tasks</span>
        </div>
        <div className="stat">
          <strong>{metrics.openCount}</strong>
          <span>Open tasks</span>
        </div>
        <div className="stat">
          <strong style={{ color: metrics.overdueCount > 0 ? "var(--danger)" : undefined }}>
            {metrics.overdueCount}
          </strong>
          <span>Overdue tasks</span>
        </div>
      </div>

      <div className="overview-grid" style={{ marginTop: 0 }}>
        <div className="panel">
          <div className="panel-header">
            <h2>
              <TrendingUp size={16} style={{ color: "var(--accent)" }} />
              7-day scheduled vs completed
            </h2>
          </div>

          <div className="bar-chart">
            {metrics.last7Days.map((d) => (
              <div className="bar-col" key={d.dateKey}>
                <div className="bar-pair">
                  <div
                    className="bar scheduled"
                    style={{ height: `${Math.round((d.scheduled / metrics.maxBar) * 100)}%` }}
                    title={`${d.scheduled} scheduled`}
                  />
                  <div
                    className="bar done"
                    style={{ height: `${Math.round((d.done / metrics.maxBar) * 100)}%` }}
                    title={`${d.done} completed`}
                  />
                </div>
                <span className="bar-label">{d.label}</span>
              </div>
            ))}
          </div>

          <div className="chart-legend">
            <span>
              <i className="legend-dot scheduled" /> Scheduled ({metrics.last7Days.reduce((a, b) => a + b.scheduled, 0)})
            </span>
            <span>
              <i className="legend-dot done" /> Completed ({metrics.last7Days.reduce((a, b) => a + b.done, 0)})
            </span>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2>
              <BarChart3 size={16} />
              Most productive days
            </h2>
          </div>

          <div className="bar-chart">
            {metrics.weekdays.map((day, idx) => (
              <div className="bar-col" key={day}>
                <div className="bar-pair">
                  <div
                    className="bar done"
                    style={{
                      height: `${Math.round((metrics.weekdayCounts[idx] / metrics.maxWeekday) * 100)}%`,
                    }}
                    title={`${metrics.weekdayCounts[idx]} completed`}
                  />
                </div>
                <span className="bar-label">{day}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="overview-grid" style={{ marginTop: 0 }}>
        <div className="panel">
          <div className="panel-header">
            <h2>
              <CheckCircle2 size={16} />
              Completion by space
            </h2>
          </div>

          <div style={{ display: "grid", gap: 14 }}>
            {metrics.bySpace.map((s) => (
              <div key={s.id}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 13,
                    marginBottom: 6,
                  }}
                >
                  <span>{s.name}</span>
                  <span className="muted">
                    {s.done}/{s.total} ({s.pct}%)
                  </span>
                </div>
                <div className="progress-track" style={{ marginTop: 0 }}>
                  <div className="progress-fill" style={{ width: `${s.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2>
              <Flame size={16} />
              Priority distribution
            </h2>
          </div>

          <div className="task-list">
            {metrics.byPriority.map((p) => (
              <div className="task-row" key={p.priority}>
                <span className={`pill priority-${p.priority}`}>{p.label}</span>
                <span className="task-title" style={{ flex: 1 }}>
                  {p.open} open · {p.done} completed
                </span>
                <span className="count-chip">{p.total} total</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}


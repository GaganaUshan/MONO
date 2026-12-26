"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  Calendar,
  Check,
  FolderKanban,
  Link2,
  ListPlus,
  Pencil,
  Plus,
  RefreshCw,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { todayKey } from "@/lib/date-utils";
import {
  GoogleAccountStatus,
  LifeGoal,
  Space,
  Task,
  spaceInputSchema,
} from "@/types/mono";
import { TaskRow } from "./task-row";

interface SpacesViewProps {
  spaces: Space[];
  tasks: Task[];
  lifeGoals?: LifeGoal[];
  selectedSpaceId: string | null;
  googleAccounts?: GoogleAccountStatus[];
  syncingCalendar?: boolean;
  onSelectSpace: (spaceId: string | null) => void;
  onCreateSpace: (name: string, description: string) => Promise<void>;
  onRenameSpace: (spaceId: string, name: string) => Promise<void>;
  onDeleteSpace: (
    space: Space,
    action: { mode: "move"; targetSpaceId: string } | { mode: "delete" }
  ) => Promise<void>;
  onUpdateLifeGoals?: (goals: LifeGoal[]) => Promise<void>;
  onAddTaskFromGoal?: (title: string, spaceId: string) => Promise<void>;
  onAssignGoogleForSpace?: (
    spaceId: string,
    targetAccountId: string | null
  ) => Promise<void>;
  onConnectGoogleForSpace?: (spaceId: string) => Promise<void>;
  onSyncGoogleAccount?: (accountId: string, label: string) => Promise<void>;
  onToggleTask: (task: Task) => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
}

export function SpacesView({
  spaces,
  tasks,
  lifeGoals = [],
  selectedSpaceId,
  googleAccounts = [],
  syncingCalendar = false,
  onSelectSpace,
  onCreateSpace,
  onRenameSpace,
  onDeleteSpace,
  onUpdateLifeGoals,
  onAddTaskFromGoal,
  onAssignGoogleForSpace,
  onConnectGoogleForSpace,
  onSyncGoogleAccount,
  onToggleTask,
  onEditTask,
  onDeleteTask,
}: SpacesViewProps) {
  const [section, setSection] = useState<"spaces" | "goals">("spaces");
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [goalTitle, setGoalTitle] = useState("");
  const [goalSpaceId, setGoalSpaceId] = useState(spaces[0]?.id || "");
  const [goalTargetDate, setGoalTargetDate] = useState("");
  const [goalSpaceFilter, setGoalSpaceFilter] = useState("all");
  const [milestoneDrafts, setMilestoneDrafts] = useState<Record<string, string>>(
    {}
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [linkingSpaceId, setLinkingSpaceId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Space | null>(null);
  const [moveTargetId, setMoveTargetId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const parsed = spaceInputSchema.safeParse({
      name: newName,
      description: newDesc,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Invalid space name.");
      return;
    }

    setBusy(true);
    try {
      await onCreateSpace(parsed.data.name, parsed.data.description || "");
      setNewName("");
      setNewDesc("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create space.");
    } finally {
      setBusy(false);
    }
  };

  const handleRename = async (spaceId: string) => {
    setError("");
    const parsed = spaceInputSchema.safeParse({ name: editingName });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Invalid space name.");
      return;
    }

    setBusy(true);
    try {
      await onRenameSpace(spaceId, parsed.data.name);
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rename space.");
    } finally {
      setBusy(false);
    }
  };

  const initiateDelete = (space: Space) => {
    const affected = tasks.filter((t) => t.spaceId === space.id);
    const other = spaces.find((s) => s.id !== space.id);
    if (!other) return;
    if (affected.length === 0) {
      onDeleteSpace(space, { mode: "delete" });
      return;
    }
    setMoveTargetId(other.id);
    setDeleteTarget(space);
  };

  const today = todayKey();
  const activeSpace =
    spaces.find((s) => s.id === selectedSpaceId) || spaces[0] || null;

  const scopedTasks = useMemo(() => {
    if (!activeSpace) return [];
    const base = tasks.filter(
      (t) =>
        t.spaceId === activeSpace.id &&
        !t.archived &&
        (showCompleted ? true : t.status !== "completed")
    );
    const rank = (t: Task): [number, string, string] => {
      if (t.status === "completed") {
        // Completed last, most recent date first
        return [3, t.dueDate ? `9999-${t.dueDate}` : "9999", t.scheduledTime || "99:99"];
      }
      if (t.dueDate && t.dueDate >= today) {
        // Nearest upcoming (Today, Tomorrow, ...) first
        return [0, t.dueDate, t.scheduledTime || "99:99"];
      }
      if (t.dueDate && t.dueDate < today) {
        // Past-due open tasks next
        return [1, t.dueDate, t.scheduledTime || "99:99"];
      }
      // Unscheduled open tasks after scheduled
      return [2, "9999-99-99", "99:99"];
    };
    return base.slice().sort((a, b) => {
      const ra = rank(a);
      const rb = rank(b);
      if (ra[0] !== rb[0]) return ra[0] - rb[0];
      if (ra[0] === 3) {
        return (b.dueDate || "").localeCompare(a.dueDate || "");
      }
      if (ra[1] !== rb[1]) return ra[1].localeCompare(rb[1]);
      return ra[2].localeCompare(rb[2]);
    });
  }, [activeSpace, tasks, showCompleted, today]);

  const handleCreateGoal = async (e: FormEvent) => {
    e.preventDefault();
    const title = goalTitle.trim();
    const targetSpace = goalSpaceId || spaces[0]?.id || "";
    if (!title || !targetSpace || !onUpdateLifeGoals) return;
    const nextGoal: LifeGoal = {
      id: `goal_${Date.now()}`,
      title: title.slice(0, 140),
      spaceId: targetSpace,
      targetDate: goalTargetDate || null,
      milestones: [],
      createdAt: new Date().toISOString(),
    };
    await onUpdateLifeGoals([nextGoal, ...lifeGoals]);
    setGoalTitle("");
    setGoalTargetDate("");
  };

  const handleAddMilestone = async (goalId: string) => {
    const text = (milestoneDrafts[goalId] || "").trim();
    if (!text || !onUpdateLifeGoals) return;
    const next = lifeGoals.map((g) =>
      g.id === goalId
        ? {
            ...g,
            milestones: [
              ...g.milestones,
              { id: `ms_${Date.now()}`, title: text.slice(0, 140), done: false },
            ],
          }
        : g
    );
    await onUpdateLifeGoals(next);
    setMilestoneDrafts((prev) => ({ ...prev, [goalId]: "" }));
  };

  const handleToggleMilestone = async (goalId: string, msId: string) => {
    if (!onUpdateLifeGoals) return;
    const next = lifeGoals.map((g) =>
      g.id === goalId
        ? {
            ...g,
            milestones: g.milestones.map((m) =>
              m.id === msId ? { ...m, done: !m.done } : m
            ),
          }
        : g
    );
    await onUpdateLifeGoals(next);
  };

  const handleDeleteGoal = async (goalId: string) => {
    if (!onUpdateLifeGoals) return;
    await onUpdateLifeGoals(lifeGoals.filter((g) => g.id !== goalId));
  };

  const visibleGoals = useMemo(
    () =>
      goalSpaceFilter === "all"
        ? lifeGoals
        : lifeGoals.filter((g) => g.spaceId === goalSpaceFilter),
    [lifeGoals, goalSpaceFilter]
  );

  return (
    <div style={{ display: "grid", gap: 20, marginTop: 22 }}>
      {/* Section Switcher: Spaces vs Life Planning Goals */}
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
            className={section === "spaces" ? "active" : ""}
            onClick={() => setSection("spaces")}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <FolderKanban size={13} />
            <span>Spaces</span>
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, opacity: 0.75 }}>
              {spaces.length}
            </span>
          </button>
          <button
            type="button"
            className={section === "goals" ? "active" : ""}
            onClick={() => setSection("goals")}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <Target size={13} />
            <span>Life Goals</span>
            {lifeGoals.length > 0 && (
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, opacity: 0.75 }}>
                {lifeGoals.length}
              </span>
            )}
          </button>
        </div>

        {section === "goals" && (
          <select
            className="select-pill"
            value={goalSpaceFilter}
            onChange={(e) => setGoalSpaceFilter(e.target.value)}
            aria-label="Filter goals by space"
          >
            <option value="all">All life areas</option>
            {spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {section === "goals" && (
        <>
          <div className="panel">
            <div className="panel-header">
              <h2>
                <Target size={16} style={{ color: "var(--accent)" }} />
                Add a Life Goal
              </h2>
            </div>
            <form onSubmit={handleCreateGoal} style={{ display: "grid", gap: 10 }}>
              <div className="quick-add-main">
                <input
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="e.g., Finish poetry collection, Complete certification, 3x weekly workouts…"
                  maxLength={140}
                />
                <button
                  type="submit"
                  className="btn-primary-sm"
                  disabled={!goalTitle.trim() || !spaces.length}
                >
                  <Plus size={15} />
                  Add goal
                </button>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <select
                  className="select-pill"
                  value={goalSpaceId || spaces[0]?.id || ""}
                  onChange={(e) => setGoalSpaceId(e.target.value)}
                >
                  {spaces.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <label className="date-field-pill">
                  <Calendar size={12} />
                  <span>Target</span>
                  <input
                    type="date"
                    value={goalTargetDate}
                    onChange={(e) => setGoalTargetDate(e.target.value)}
                  />
                </label>
              </div>
            </form>
          </div>

          {visibleGoals.length === 0 ? (
            <div className="panel">
              <div className="empty-state">
                No life goals yet. Add a big-picture goal for Career, Personal,
                Fitness, or Creative above and break it into milestones.
              </div>
            </div>
          ) : (
            <div className="spaces-grid">
              {visibleGoals.map((goal) => {
                const sp = spaces.find((s) => s.id === goal.spaceId);
                const total = goal.milestones.length;
                const done = goal.milestones.filter((m) => m.done).length;
                const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                return (
                  <div
                    key={goal.id}
                    className="panel"
                    style={{ display: "grid", gap: 10, alignContent: "start" }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ fontSize: 14.5, display: "block" }}>
                          {goal.title}
                        </strong>
                        <span className="muted" style={{ fontSize: 11.5 }}>
                          {sp?.name || "Life"}
                          {goal.targetDate ? ` · Target ${goal.targetDate}` : ""}
                        </span>
                      </div>
                      <div style={{ display: "flex", gap: 4 }}>
                        {onAddTaskFromGoal && (
                          <button
                            type="button"
                            className="btn-icon"
                            title="Create a scheduled task from this goal"
                            onClick={() =>
                              onAddTaskFromGoal(goal.title, goal.spaceId)
                            }
                          >
                            <ListPlus size={14} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-icon"
                          title="Delete goal"
                          onClick={() => handleDeleteGoal(goal.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Progress bar */}
                    <div style={{ display: "grid", gap: 4 }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: 11.5,
                        }}
                      >
                        <span className="muted">
                          {total > 0
                            ? `${done} of ${total} milestones`
                            : "Add milestones to track progress"}
                        </span>
                        <span
                          style={{
                            fontFamily: "var(--font-mono)",
                            color: "var(--accent-text)",
                          }}
                        >
                          {pct}%
                        </span>
                      </div>
                      <div
                        style={{
                          height: 6,
                          borderRadius: 999,
                          background: "var(--bg-elevated)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${pct}%`,
                            height: "100%",
                            background: "var(--accent)",
                            transition: "width 0.2s ease",
                          }}
                        />
                      </div>
                    </div>

                    {/* Milestones list */}
                    {goal.milestones.length > 0 && (
                      <div style={{ display: "grid", gap: 6 }}>
                        {goal.milestones.map((ms) => (
                          <label
                            key={ms.id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              fontSize: 12.5,
                              cursor: "pointer",
                              opacity: ms.done ? 0.65 : 1,
                              textDecoration: ms.done ? "line-through" : "none",
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={ms.done}
                              onChange={() =>
                                handleToggleMilestone(goal.id, ms.id)
                              }
                            />
                            <span>{ms.title}</span>
                          </label>
                        ))}
                      </div>
                    )}

                    {/* Inline add milestone */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleAddMilestone(goal.id);
                      }}
                      style={{ display: "flex", gap: 6 }}
                    >
                      <input
                        className="input"
                        style={{ padding: "6px 10px", fontSize: 12 }}
                        value={milestoneDrafts[goal.id] || ""}
                        onChange={(e) =>
                          setMilestoneDrafts((prev) => ({
                            ...prev,
                            [goal.id]: e.target.value,
                          }))
                        }
                        placeholder="Add milestone…"
                        maxLength={140}
                      />
                      <button
                        type="submit"
                        className="btn-secondary"
                        style={{ padding: "6px 10px", fontSize: 12 }}
                        disabled={!(milestoneDrafts[goal.id] || "").trim()}
                      >
                        <Plus size={13} />
                      </button>
                    </form>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {section === "spaces" && (
        <>
      <div className="panel">
        <div className="panel-header">
          <h2>
            <FolderKanban size={16} />
            Create a space
          </h2>
        </div>

        <form onSubmit={handleCreate} style={{ display: "grid", gap: 10 }}>
          <div className="quick-add-main">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Space name (e.g., Health, Finance, Side Project…)"
              maxLength={80}
              disabled={busy}
            />
            <button
              type="submit"
              className="btn-primary-sm"
              disabled={!newName.trim() || busy}
            >
              <Plus size={15} />
              Add space
            </button>
          </div>
          <input
            className="input"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Optional description…"
            maxLength={240}
            style={{ padding: "9px 12px" }}
          />
        </form>

        {error && <div className="error-banner">{error}</div>}
      </div>

      <div className="spaces-grid">
        {spaces.map((space) => {
          const spaceTasks = tasks.filter(
            (t) => t.spaceId === space.id && !t.archived
          );
          const openCount = spaceTasks.filter(
            (t) => t.status !== "completed"
          ).length;
          const isEditing = editingId === space.id;
          const isSelected = activeSpace?.id === space.id;

          return (
            <div
              key={space.id}
              className={`space-card ${isSelected ? "active" : ""}`}
            >
              <div className="space-card-top">
                {isEditing ? (
                  <div style={{ display: "flex", gap: 6, flex: 1 }}>
                    <input
                      className="input"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      maxLength={80}
                      autoFocus
                      style={{ padding: "6px 10px" }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleRename(space.id);
                        }
                        if (e.key === "Escape") setEditingId(null);
                      }}
                    />
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() => handleRename(space.id)}
                      aria-label="Save space name"
                    >
                      <Check size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() => setEditingId(null)}
                      aria-label="Cancel rename"
                    >
                      <X size={15} />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onSelectSpace(space.id)}
                      className="space-card-title"
                      style={{
                        background: "transparent",
                        border: 0,
                        padding: 0,
                        textAlign: "left",
                      }}
                    >
                      <span
                        className="space-dot"
                        style={{
                          background: isSelected
                            ? "var(--accent)"
                            : "var(--muted)",
                        }}
                      />
                      <span>{space.name}</span>
                    </button>

                    <div style={{ display: "flex", gap: 2 }}>
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => {
                          setEditingId(space.id);
                          setEditingName(space.name);
                        }}
                        aria-label={`Rename ${space.name}`}
                      >
                        <Pencil size={14} />
                      </button>
                      {spaces.length > 1 && (
                        <button
                          type="button"
                          className="btn-icon"
                          onClick={() => initiateDelete(space)}
                          aria-label={`Delete ${space.name}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>

              {space.description && (
                <p className="muted" style={{ fontSize: 12.5 }}>
                  {space.description}
                </p>
              )}

              {(() => {
                const linkedAcc = googleAccounts.find(
                  (a) =>
                    a.spaceIds?.includes(space.id) || a.spaceId === space.id
                );
                const isPicking = linkingSpaceId === space.id;
                return (
                  <div style={{ display: "grid", gap: 6 }}>
                    <div className="space-sync-row">
                      {linkedAcc ? (
                        <>
                          <button
                            type="button"
                            className="pill"
                            style={{
                              maxWidth: "100%",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              cursor: "pointer",
                            }}
                            title="Click to change or unlink Google Calendar"
                            onClick={() =>
                              setLinkingSpaceId(isPicking ? null : space.id)
                            }
                          >
                            <Calendar size={11} />
                            {linkedAcc.email}
                          </button>
                          <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
                            {onConnectGoogleForSpace && (
                              <button
                                type="button"
                                className="btn-icon"
                                title="Change or add Google Calendar link"
                                onClick={() =>
                                  setLinkingSpaceId(isPicking ? null : space.id)
                                }
                              >
                                <Plus size={13} />
                              </button>
                            )}
                            {onSyncGoogleAccount && (
                              <button
                                type="button"
                                className="btn-icon"
                                title={`Sync ${space.name} (${linkedAcc.email})`}
                                onClick={() =>
                                  onSyncGoogleAccount(
                                    linkedAcc.accountId,
                                    space.name
                                  )
                                }
                                disabled={syncingCalendar}
                              >
                                <RefreshCw
                                  size={13}
                                  className={syncingCalendar ? "spin" : ""}
                                />
                              </button>
                            )}
                          </div>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: "4px 9px", fontSize: 11.5 }}
                          onClick={() => {
                            if (googleAccounts.length > 0 && onAssignGoogleForSpace) {
                              setLinkingSpaceId(isPicking ? null : space.id);
                            } else if (onConnectGoogleForSpace) {
                              onConnectGoogleForSpace(space.id);
                            }
                          }}
                        >
                          <Plus size={12} />
                          Link Google Calendar
                        </button>
                      )}
                    </div>

                    {isPicking && (
                      <div
                        style={{
                          display: "grid",
                          gap: 6,
                          padding: "8px 9px",
                          borderRadius: 10,
                          border: "1px solid var(--line-strong)",
                          background: "var(--bg-elevated)",
                        }}
                      >
                        {googleAccounts.length > 0 && onAssignGoogleForSpace && (
                          <select
                            className="select-pill"
                            style={{ width: "100%", fontSize: 12 }}
                            value={linkedAcc?.accountId || ""}
                            onChange={async (e) => {
                              const val = e.target.value;
                              await onAssignGoogleForSpace(
                                space.id,
                                val ? val : null
                              );
                              setLinkingSpaceId(null);
                            }}
                          >
                            <option value="">Unlinked (no dedicated calendar)</option>
                            {googleAccounts.map((acc) => (
                              <option key={acc.accountId} value={acc.accountId}>
                                {acc.email}
                              </option>
                            ))}
                          </select>
                        )}
                        <div style={{ display: "flex", gap: 6, justifyContent: "space-between" }}>
                          {onConnectGoogleForSpace && (
                            <button
                              type="button"
                              className="btn-secondary"
                              style={{ padding: "4px 8px", fontSize: 11 }}
                              onClick={() => {
                                setLinkingSpaceId(null);
                                onConnectGoogleForSpace(space.id);
                              }}
                            >
                              <Link2 size={11} />
                              + New Google account
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn-icon"
                            style={{ width: 24, height: 24 }}
                            onClick={() => setLinkingSpaceId(null)}
                            aria-label="Close calendar picker"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  fontSize: 12.5,
                  color: "var(--muted)",
                }}
              >
                <span>
                  {openCount} open · {spaceTasks.length} total
                </span>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: "5px 10px", fontSize: 12 }}
                  onClick={() => onSelectSpace(space.id)}
                >
                  {isSelected ? "Viewing" : "View tasks"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {activeSpace && (
        <div className="panel">
          <div className="panel-header" style={{ flexWrap: "wrap" }}>
            <h2>
              {activeSpace.name} tasks
              <span className="count-chip">{scopedTasks.length}</span>
            </h2>
            <div className="segmented">
              <button
                type="button"
                className={!showCompleted ? "active" : ""}
                onClick={() => setShowCompleted(false)}
              >
                Upcoming / Open
              </button>
              <button
                type="button"
                className={showCompleted ? "active" : ""}
                onClick={() => setShowCompleted(true)}
              >
                Include completed
              </button>
            </div>
          </div>

          {scopedTasks.length ? (
            <div className="task-list">
              {scopedTasks.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  space={activeSpace}
                  onToggle={onToggleTask}
                  onEdit={onEditTask}
                  onDelete={onDeleteTask}
                />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <strong>No tasks in {activeSpace.name} yet</strong>
              <span>Use Quick add on Overview or Calendar to assign tasks here.</span>
            </div>
          )}
        </div>
      )}

      {/* Explicit Space Deletion Confirmation Modal */}
      {deleteTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <h2 style={{ margin: "0 0 8px", fontSize: 18 }}>
              Delete &ldquo;{deleteTarget.name}&rdquo;?
            </h2>
            <p className="muted" style={{ marginBottom: 16 }}>
              This space has{" "}
              {tasks.filter((t) => t.spaceId === deleteTarget.id).length} task(s).
              Choose what to do with them before deleting:
            </p>

            <div className="field" style={{ margin: "0 0 16px" }}>
              <label htmlFor="move-space-select">Move tasks to</label>
              <select
                id="move-space-select"
                value={moveTargetId}
                onChange={(e) => setMoveTargetId(e.target.value)}
              >
                {spaces
                  .filter((s) => s.id !== deleteTarget.id)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger-sm"
                onClick={async () => {
                  await onDeleteSpace(deleteTarget, { mode: "delete" });
                  setDeleteTarget(null);
                }}
              >
                Delete tasks permanently
              </button>
              <button
                type="button"
                className="btn-primary-sm"
                onClick={async () => {
                  await onDeleteSpace(deleteTarget, {
                    mode: "move",
                    targetSpaceId: moveTargetId,
                  });
                  setDeleteTarget(null);
                }}
              >
                Move tasks & delete space
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}

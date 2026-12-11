"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  Calendar,
  Check,
  FolderKanban,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { todayKey } from "@/lib/date-utils";
import {
  GoogleAccountStatus,
  Space,
  Task,
  spaceInputSchema,
} from "@/types/mono";
import { TaskRow } from "./task-row";

interface SpacesViewProps {
  spaces: Space[];
  tasks: Task[];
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
  onConnectGoogleForSpace?: (spaceId: string) => Promise<void>;
  onSyncGoogleAccount?: (accountId: string, label: string) => Promise<void>;
  onToggleTask: (task: Task) => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
}

export function SpacesView({
  spaces,
  tasks,
  selectedSpaceId,
  googleAccounts = [],
  syncingCalendar = false,
  onSelectSpace,
  onCreateSpace,
  onRenameSpace,
  onDeleteSpace,
  onConnectGoogleForSpace,
  onSyncGoogleAccount,
  onToggleTask,
  onEditTask,
  onDeleteTask,
}: SpacesViewProps) {
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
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

  return (
    <div style={{ display: "grid", gap: 20, marginTop: 22 }}>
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
                  (a) => a.spaceId === space.id
                );
                return (
                  <div className="space-sync-row">
                    {linkedAcc ? (
                      <>
                        <span className="pill" style={{ maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis" }}>
                          <Calendar size={11} />
                          {linkedAcc.email}
                        </span>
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
                      </>
                    ) : (
                      onConnectGoogleForSpace && (
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: "4px 9px", fontSize: 11.5 }}
                          onClick={() => onConnectGoogleForSpace(space.id)}
                        >
                          <Link2 size={11} />
                          Link Google Calendar (optional)
                        </button>
                      )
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
    </div>
  );
}

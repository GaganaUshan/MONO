"use client";

import { ChangeEvent, useMemo, useState } from "react";
import {
  Archive,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Printer,
  RotateCcw,
  Upload,
} from "lucide-react";
import { currentMonthKey } from "@/lib/date-utils";
import {
  buildMonthlyReportData,
  createJsonBackup,
  generateMonthlyMarkdown,
  generateMonthlyPdfBlob,
  generateTasksCsv,
  parseAndVerifyBackup,
  triggerBlobDownload,
} from "@/lib/reports";
import {
  MonoBackupPayload,
  PRIORITY_LABELS,
  Space,
  Task,
  UserPreferences,
} from "@/types/mono";

interface ReportsViewProps {
  uid: string;
  userName: string;
  userEmail: string | null;
  tasks: Task[];
  spaces: Space[];
  preferences: UserPreferences;
  onSaveReflection: (
    monthKey: string,
    reflection: string,
    nextGoals: string
  ) => Promise<void>;
  onRestoreBackup: (payload: MonoBackupPayload) => Promise<void>;
  onArchiveOldCompleted: () => Promise<number>;
}

export function ReportsView({
  uid,
  userName,
  userEmail,
  tasks,
  spaces,
  preferences,
  onSaveReflection,
  onRestoreBackup,
  onArchiveOldCompleted,
}: ReportsViewProps) {
  const [monthKey, setMonthKey] = useState(currentMonthKey());
  const saved = preferences.monthlyReflections?.[monthKey];
  const [reflection, setReflection] = useState(saved?.reflection || "");
  const [nextGoals, setNextGoals] = useState(saved?.nextGoals || "");
  const [savingNotes, setSavingNotes] = useState(false);

  const [restorePreview, setRestorePreview] = useState<{
    payload: MonoBackupPayload;
    checksumValid: boolean;
    sameOwner: boolean;
  } | null>(null);
  const [restoreError, setRestoreError] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");

  const report = useMemo(
    () =>
      buildMonthlyReportData({
        monthKey,
        userName,
        tasks,
        spaces,
        reflection,
        nextGoals,
      }),
    [monthKey, userName, tasks, spaces, reflection, nextGoals]
  );

  const handleMonthChange = (nextMonth: string) => {
    setMonthKey(nextMonth);
    const nextSaved = preferences.monthlyReflections?.[nextMonth];
    setReflection(nextSaved?.reflection || "");
    setNextGoals(nextSaved?.nextGoals || "");
  };

  const handleSaveNotes = async () => {
    setSavingNotes(true);
    try {
      await onSaveReflection(monthKey, reflection, nextGoals);
      setStatusMsg("Monthly reflection and goals saved.");
    } finally {
      setSavingNotes(false);
    }
  };

  const handleDownloadPdf = () => {
    const blob = generateMonthlyPdfBlob(report);
    const safeLabel = report.monthLabel.replace(/\s+/g, "_");
    triggerBlobDownload(blob, `MONO_${safeLabel}_Report.pdf`);
    setStatusMsg("PDF report downloaded.");
  };

  const handleDownloadMarkdown = () => {
    const md = generateMonthlyMarkdown(report);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const safeLabel = report.monthLabel.replace(/\s+/g, "_");
    triggerBlobDownload(blob, `MONO_${safeLabel}_Report.md`);
  };

  const handleDownloadCsv = () => {
    const csv = generateTasksCsv(tasks, spaces);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    triggerBlobDownload(blob, `MONO_${monthKey}_Tasks.csv`);
  };

  const handleDownloadBackup = async () => {
    setBusy(true);
    try {
      const payload = await createJsonBackup({
        ownerUid: uid,
        ownerEmail: userEmail,
        period: monthKey,
        preferences,
        spaces,
        tasks,
      });
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });
      const safeLabel = report.monthLabel.replace(/\s+/g, "_");
      triggerBlobDownload(blob, `MONO_${safeLabel}_Backup.json`);
      setStatusMsg("Versioned JSON backup downloaded with SHA-256 checksum.");
    } finally {
      setBusy(false);
    }
  };

  const handleSelectBackupFile = async (e: ChangeEvent<HTMLInputElement>) => {
    setRestoreError("");
    setRestorePreview(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const verified = await parseAndVerifyBackup(text, uid);
      setRestorePreview(verified);
    } catch (err) {
      setRestoreError(
        err instanceof Error ? err.message : "Could not read backup file."
      );
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview) return;
    setBusy(true);
    setRestoreError("");
    try {
      await onRestoreBackup(restorePreview.payload);
      setStatusMsg(
        `Restored ${restorePreview.payload.manifest.spacesCount} space(s) and ${restorePreview.payload.manifest.tasksCount} task(s).`
      );
      setRestorePreview(null);
    } catch (err) {
      setRestoreError(
        err instanceof Error ? err.message : "Backup restoration failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveCompleted = async () => {
    setBusy(true);
    try {
      const count = await onArchiveOldCompleted();
      setStatusMsg(
        count > 0
          ? `Archived ${count} completed task(s) from previous months.`
          : "No completed tasks from previous months needed archiving."
      );
    } finally {
      setBusy(false);
    }
  };

  const archivedCount = tasks.filter((t) => t.archived).length;

  return (
    <div style={{ display: "grid", gap: 20, marginTop: 22 }}>
      <div className="panel no-print">
        <div className="panel-header" style={{ flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <h2>
              <FileText size={16} style={{ color: "var(--accent)" }} />
              Monthly report
            </h2>
            <input
              type="month"
              className="date-pill"
              value={monthKey}
              onChange={(e) => handleMonthChange(e.target.value)}
              aria-label="Report month"
            />
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn-primary-sm"
              onClick={handleDownloadPdf}
            >
              <Download size={14} />
              Export PDF
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => window.print()}
            >
              <Printer size={14} />
              Print / Save PDF
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleDownloadMarkdown}
            >
              <FileText size={14} />
              Markdown
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleDownloadCsv}
            >
              <FileSpreadsheet size={14} />
              CSV
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="success-banner" style={{ marginTop: 8 }}>
            <CheckCircle2 size={16} />
            <span>{statusMsg}</span>
          </div>
        )}
      </div>

      {/* Editorial Report Preview (also print-ready) */}
      <div className="panel report-sheet">
        <div className="report-cover">
          <div>
            <span className="eyebrow" style={{ margin: 0 }}>
              MONO MONTHLY REPORT
            </span>
            <h2 style={{ fontSize: 24, marginTop: 6 }}>{report.monthLabel}</h2>
            <p className="muted" style={{ fontSize: 13 }}>
              Prepared for {report.userName} · Most productive day:{" "}
              {report.mostProductiveDay}
            </p>
          </div>
          <div className="report-rate">
            <strong>{report.completionRate}%</strong>
            <span>Completion rate</span>
          </div>
        </div>

        <div className="insights-kpi-row" style={{ marginTop: 18 }}>
          <div className="stat">
            <strong>{report.createdCount}</strong>
            <span>Created in month</span>
          </div>
          <div className="stat accent">
            <strong>{report.completedCount}</strong>
            <span>Completed</span>
          </div>
          <div className="stat">
            <strong>{report.remainingCount}</strong>
            <span>Carry-forward</span>
          </div>
          <div className="stat">
            <strong>{report.overdueCount}</strong>
            <span>Overdue</span>
          </div>
        </div>

        <div className="overview-grid" style={{ marginTop: 18 }}>
          <div>
            <h3 className="report-subhead">Space breakdown</h3>
            <div style={{ display: "grid", gap: 10 }}>
              {report.spaceBreakdown.map((s) => (
                <div key={s.spaceId}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 12.5,
                      marginBottom: 4,
                    }}
                  >
                    <span>{s.name}</span>
                    <span className="muted">
                      {s.completed}/{s.total} ({s.rate}%)
                    </span>
                  </div>
                  <div className="progress-track" style={{ marginTop: 0 }}>
                    <div
                      className="progress-fill"
                      style={{ width: `${s.rate}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="report-subhead">Priority breakdown</h3>
            <div className="task-list">
              {report.priorityBreakdown.map((p) => (
                <div className="task-row" key={p.priority}>
                  <span className={`pill priority-${p.priority}`}>
                    {p.label}
                  </span>
                  <span className="task-title" style={{ flex: 1 }}>
                    {p.completed} completed of {p.total}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="overview-grid" style={{ marginTop: 18 }}>
          <div>
            <h3 className="report-subhead">
              Key achievements ({report.achievements.length})
            </h3>
            {report.achievements.length ? (
              <div className="task-list">
                {report.achievements.map((t) => (
                  <div className="task-row" key={t.id}>
                    <span className={`pill priority-${t.priority}`}>
                      {PRIORITY_LABELS[t.priority]}
                    </span>
                    <span className="task-title">{t.title}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">No completed tasks in this month yet.</p>
            )}
          </div>

          <div>
            <h3 className="report-subhead">
              Carry-forward tasks ({report.carryForward.length})
            </h3>
            {report.carryForward.length ? (
              <div className="task-list">
                {report.carryForward.map((t) => (
                  <div className="task-row" key={t.id}>
                    <span className={`pill priority-${t.priority}`}>
                      {PRIORITY_LABELS[t.priority]}
                    </span>
                    <span className="task-title">{t.title}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">Nothing left unfinished.</p>
            )}
          </div>
        </div>

        <div className="no-print" style={{ marginTop: 22, display: "grid", gap: 12 }}>
          <div className="drawer-grid-2">
            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="month-reflection">Monthly reflection</label>
              <textarea
                id="month-reflection"
                rows={3}
                value={reflection}
                onChange={(e) => setReflection(e.target.value)}
                placeholder="What went well? What slowed you down?"
              />
            </div>
            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="month-goals">Next month goals</label>
              <textarea
                id="month-goals"
                rows={3}
                value={nextGoals}
                onChange={(e) => setNextGoals(e.target.value)}
                placeholder="Top outcomes for next month…"
              />
            </div>
          </div>
          <div>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleSaveNotes}
              disabled={savingNotes}
            >
              {savingNotes ? "Saving…" : "Save reflection to report"}
            </button>
          </div>
        </div>
      </div>

      {/* Full Backups, Restore & Archive */}
      <div className="overview-grid no-print" style={{ marginTop: 0 }}>
        <div className="panel">
          <div className="panel-header">
            <h2>
              <FileJson size={16} />
              Full JSON Backup & Restore
            </h2>
          </div>
          <p className="muted" style={{ marginBottom: 14, fontSize: 13 }}>
            Export a complete, checksum-verified JSON snapshot of your spaces,
            tasks, subtasks, recurrence rules, and preferences.
          </p>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn-primary-sm"
              onClick={handleDownloadBackup}
              disabled={busy}
            >
              <Download size={14} />
              Download JSON Backup
            </button>

            <label className="btn-secondary" style={{ cursor: "pointer" }}>
              <Upload size={14} />
              Restore from Backup
              <input
                type="file"
                accept="application/json,.json"
                onChange={handleSelectBackupFile}
                style={{ display: "none" }}
              />
            </label>
          </div>

          {restoreError && <div className="error-banner">{restoreError}</div>}

          {restorePreview && (
            <div className="restore-box">
              <strong>Backup verification</strong>
              <p className="muted" style={{ fontSize: 12.5 }}>
                Backup ID: {restorePreview.payload.backupId} · Schema{" "}
                {restorePreview.payload.schemaVersion} ·{" "}
                {restorePreview.payload.manifest.spacesCount} spaces ·{" "}
                {restorePreview.payload.manifest.tasksCount} tasks
              </p>
              <p className="muted" style={{ fontSize: 12.5 }}>
                Checksum:{" "}
                {restorePreview.checksumValid ? "Verified (SHA-256)" : "Mismatch"}{" "}
                · Owner:{" "}
                {restorePreview.sameOwner
                  ? "Matches your account"
                  : "Different account (importing into your account)"}
              </p>
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <button
                  type="button"
                  className="btn-primary-sm"
                  onClick={handleConfirmRestore}
                  disabled={busy || !restorePreview.checksumValid}
                >
                  <RotateCcw size={14} />
                  Confirm restore (skip duplicates)
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setRestorePreview(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2>
              <Archive size={16} />
              Archive & Retention
            </h2>
            <span className="count-chip">{archivedCount} archived</span>
          </div>
          <p className="muted" style={{ marginBottom: 14, fontSize: 13 }}>
            Keep your active workspace fast by archiving completed tasks from
            previous months. Archived tasks stay preserved for monthly reports
            and backups.
          </p>

          <button
            type="button"
            className="btn-secondary"
            onClick={handleArchiveCompleted}
            disabled={busy}
          >
            <Archive size={14} />
            Archive past-month completed tasks
          </button>
        </div>
      </div>
    </div>
  );
}


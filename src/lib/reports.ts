import { formatMonthLabel, isTaskOverdue, timestampToIso } from "./date-utils";
import {
  MonoBackupPayload,
  PRIORITY_LABELS,
  Space,
  TASK_PRIORITIES,
  Task,
  TaskPriority,
  UserPreferences,
} from "@/types/mono";

export interface MonthlyReportData {
  monthKey: string;
  monthLabel: string;
  userName: string;
  totalInPeriod: number;
  createdCount: number;
  completedCount: number;
  remainingCount: number;
  overdueCount: number;
  completionRate: number;
  mostProductiveDay: string;
  spaceBreakdown: Array<{
    spaceId: string;
    name: string;
    total: number;
    completed: number;
    rate: number;
  }>;
  priorityBreakdown: Array<{
    priority: TaskPriority;
    label: string;
    total: number;
    completed: number;
  }>;
  achievements: Task[];
  carryForward: Task[];
  reflection: string;
  nextGoals: string;
}

function taskMatchesMonth(task: Task, monthKey: string): boolean {
  const createdIso = timestampToIso(task.createdAt);
  const completedIso = timestampToIso(task.completedAt);
  if (task.dueDate && task.dueDate.startsWith(monthKey)) return true;
  if (task.deadline && task.deadline.startsWith(monthKey)) return true;
  if (createdIso && createdIso.slice(0, 7) === monthKey) return true;
  if (completedIso && completedIso.slice(0, 7) === monthKey) return true;
  return false;
}

export function buildMonthlyReportData(params: {
  monthKey: string;
  userName: string;
  tasks: Task[];
  spaces: Space[];
  reflection?: string;
  nextGoals?: string;
}): MonthlyReportData {
  const { monthKey, userName, tasks, spaces, reflection = "", nextGoals = "" } = params;
  const scoped = tasks.filter((t) => taskMatchesMonth(t, monthKey));
  const createdCount = tasks.filter((t) => {
    const iso = timestampToIso(t.createdAt);
    return iso ? iso.slice(0, 7) === monthKey : false;
  }).length;

  const completedTasks = scoped.filter((t) => t.status === "completed");
  const remainingTasks = scoped.filter((t) => t.status !== "completed");
  const overdueCount = remainingTasks.filter((t) => isTaskOverdue(t)).length;
  const completionRate = scoped.length
    ? Math.round((completedTasks.length / scoped.length) * 100)
    : 0;

  // Productive weekday calculation
  const dayCounts = new Map<string, number>();
  for (const t of completedTasks) {
    const iso = timestampToIso(t.completedAt) || t.dueDate;
    if (!iso) continue;
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) continue;
    const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(dt);
    dayCounts.set(weekday, (dayCounts.get(weekday) || 0) + 1);
  }
  let mostProductiveDay = "—";
  let bestCount = 0;
  for (const [day, count] of dayCounts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      mostProductiveDay = `${day} (${count})`;
    }
  }

  const spaceBreakdown = spaces.map((s) => {
    const inSpace = scoped.filter((t) => t.spaceId === s.id);
    const done = inSpace.filter((t) => t.status === "completed").length;
    return {
      spaceId: s.id,
      name: s.name,
      total: inSpace.length,
      completed: done,
      rate: inSpace.length ? Math.round((done / inSpace.length) * 100) : 0,
    };
  });

  const priorityBreakdown = TASK_PRIORITIES.map((p) => {
    const inP = scoped.filter((t) => t.priority === p);
    const done = inP.filter((t) => t.status === "completed").length;
    return {
      priority: p,
      label: PRIORITY_LABELS[p],
      total: inP.length,
      completed: done,
    };
  });

  const priorityRank: Record<TaskPriority, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
  };

  const achievements = [...completedTasks]
    .sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority])
    .slice(0, 12);

  const carryForward = [...remainingTasks]
    .sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority])
    .slice(0, 15);

  return {
    monthKey,
    monthLabel: formatMonthLabel(monthKey),
    userName,
    totalInPeriod: scoped.length,
    createdCount,
    completedCount: completedTasks.length,
    remainingCount: remainingTasks.length,
    overdueCount,
    completionRate,
    mostProductiveDay,
    spaceBreakdown,
    priorityBreakdown,
    achievements,
    carryForward,
    reflection,
    nextGoals,
  };
}

// ---------- Pure TypeScript Multi-Page PDF 1.4 Generator ----------
function sanitizePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapLines(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if ((line + " " + word).trim().length > maxChars) {
      if (line) lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function generateMonthlyPdfBlob(report: MonthlyReportData): Blob {
  const pageWidth = 612;
  const pageHeight = 792;
  const marginX = 52;
  const pages: string[][] = [[]];
  let y = 730;

  const ensureSpace = (needed: number) => {
    if (y - needed < 56) {
      pages.push([]);
      y = 740;
    }
  };

  const addCmd = (cmd: string) => {
    pages[pages.length - 1].push(cmd);
  };

  const drawText = (
    text: string,
    x: number,
    size: number,
    bold = false,
    color = "0.1 0.1 0.1"
  ) => {
    const font = bold ? "/F2" : "/F1";
    addCmd(`BT ${font} ${size} Tf ${color} rg ${x} ${y} Td (${sanitizePdfText(text)}) Tj ET`);
  };

  // Cover Header Banner
  addCmd(`0.04 0.04 0.04 rg 0 ${pageHeight - 135} ${pageWidth} 135 re f`);
  addCmd(`0.84 1 0.37 rg ${marginX} ${pageHeight - 42} 10 10 re f`);
  y = pageHeight - 41;
  drawText("MONO", marginX + 16, 15, true, "1 1 1");
  y = pageHeight - 74;
  drawText(`${report.monthLabel} — Monthly Report`, marginX, 22, true, "1 1 1");
  y = pageHeight - 98;
  drawText(
    `Prepared for ${report.userName}  |  Generated ${new Date().toISOString().slice(0, 10)}`,
    marginX,
    10,
    false,
    "0.72 0.72 0.72"
  );

  y = pageHeight - 168;

  const drawSectionTitle = (title: string) => {
    ensureSpace(34);
    y -= 6;
    drawText(title.toUpperCase(), marginX, 11, true, "0.25 0.25 0.25");
    y -= 6;
    addCmd(`0.85 0.85 0.85 RG 0.8 w ${marginX} ${y} m ${pageWidth - marginX} ${y} l S`);
    y -= 16;
  };

  const drawParagraph = (text: string, indent = 0, size = 10, bold = false) => {
    const lines = wrapLines(text, 84);
    for (const ln of lines) {
      ensureSpace(16);
      drawText(ln, marginX + indent, size, bold);
      y -= 14;
    }
  };

  drawSectionTitle("Executive Summary");
  drawParagraph(`Completion Rate: ${report.completionRate}% (${report.completedCount} completed of ${report.totalInPeriod} active period tasks)`, 0, 10.5, true);
  drawParagraph(`Tasks Created: ${report.createdCount}   |   Remaining / Carry-Forward: ${report.remainingCount}   |   Overdue: ${report.overdueCount}`);
  drawParagraph(`Most Productive Day: ${report.mostProductiveDay}`);
  y -= 6;

  drawSectionTitle("Space Breakdown");
  if (report.spaceBreakdown.length === 0) {
    drawParagraph("No spaces recorded.");
  } else {
    for (const s of report.spaceBreakdown) {
      ensureSpace(16);
      drawParagraph(`- ${s.name}: ${s.completed}/${s.total} completed (${s.rate}%)`);
    }
  }
  y -= 6;

  drawSectionTitle("Priority Analysis");
  for (const p of report.priorityBreakdown) {
    ensureSpace(16);
    drawParagraph(`- ${p.label}: ${p.completed}/${p.total} completed`);
  }
  y -= 6;

  drawSectionTitle("Key Achievements");
  if (report.achievements.length === 0) {
    drawParagraph("No completed tasks recorded for this month.");
  } else {
    for (const t of report.achievements) {
      drawParagraph(`[DONE] (${PRIORITY_LABELS[t.priority]}) ${t.title}`, 4, 9.5);
    }
  }
  y -= 6;

  drawSectionTitle("Carry-Forward & Unfinished Tasks");
  if (report.carryForward.length === 0) {
    drawParagraph("All tasks for this period were completed.");
  } else {
    for (const t of report.carryForward) {
      const due = t.dueDate ? ` [Due ${t.dueDate}]` : "";
      drawParagraph(`[OPEN] (${PRIORITY_LABELS[t.priority]}) ${t.title}${due}`, 4, 9.5);
    }
  }

  if (report.reflection.trim() || report.nextGoals.trim()) {
    y -= 6;
    drawSectionTitle("Reflections & Next Month Goals");
    if (report.reflection.trim()) {
      drawParagraph("Reflection:", 0, 10, true);
      drawParagraph(report.reflection, 6, 9.5);
    }
    if (report.nextGoals.trim()) {
      drawParagraph("Next Month Goals:", 0, 10, true);
      drawParagraph(report.nextGoals, 6, 9.5);
    }
  }

  // Assemble PDF Objects
  const objects: string[] = [];
  const pageObjNums: number[] = [];

  // 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold
  objects.push("1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj");
  objects.push(""); // placeholder for /Pages
  objects.push("3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj");
  objects.push("4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj");

  for (const cmds of pages) {
    const stream = cmds.join("\n");
    const contentObjNum = objects.length + 1;
    objects.push(
      `${contentObjNum} 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj`
    );
    const pageObjNum = objects.length + 1;
    pageObjNums.push(pageObjNum);
    objects.push(
      `${pageObjNum} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >> endobj`
    );
  }

  objects[1] = `2 0 obj << /Type /Pages /Kids [${pageObjNums
    .map((n) => `${n} 0 R`)
    .join(" ")}] /Count ${pageObjNums.length} >> endobj`;

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj + "\n";
  }

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  return new Blob([pdf], { type: "application/pdf" });
}

export function generateMonthlyMarkdown(report: MonthlyReportData): string {
  const lines: string[] = [
    `# MONO — ${report.monthLabel} Report`,
    `Prepared for **${report.userName}** · Generated ${new Date().toISOString().slice(0, 10)}`,
    "",
    "## Executive Summary",
    `- **Completion Rate:** ${report.completionRate}% (${report.completedCount}/${report.totalInPeriod})`,
    `- **Tasks Created:** ${report.createdCount}`,
    `- **Carry-Forward:** ${report.remainingCount}`,
    `- **Overdue:** ${report.overdueCount}`,
    `- **Most Productive Day:** ${report.mostProductiveDay}`,
    "",
    "## Space Breakdown",
    ...report.spaceBreakdown.map(
      (s) => `- **${s.name}:** ${s.completed}/${s.total} completed (${s.rate}%)`
    ),
    "",
    "## Priority Analysis",
    ...report.priorityBreakdown.map(
      (p) => `- **${p.label}:** ${p.completed}/${p.total} completed`
    ),
    "",
    "## Key Achievements",
    ...(report.achievements.length
      ? report.achievements.map(
          (t) => `- [x] **(${PRIORITY_LABELS[t.priority]})** ${t.title}`
        )
      : ["- None recorded."]),
    "",
    "## Carry-Forward Tasks",
    ...(report.carryForward.length
      ? report.carryForward.map(
          (t) =>
            `- [ ] **(${PRIORITY_LABELS[t.priority]})** ${t.title}${t.dueDate ? ` — due ${t.dueDate}` : ""}`
        )
      : ["- None."]),
  ];

  if (report.reflection.trim() || report.nextGoals.trim()) {
    lines.push("", "## Reflections & Next Month Goals");
    if (report.reflection.trim()) {
      lines.push("### Reflection", report.reflection.trim(), "");
    }
    if (report.nextGoals.trim()) {
      lines.push("### Next Month Goals", report.nextGoals.trim());
    }
  }

  return lines.join("\n");
}

export function generateTasksCsv(tasks: Task[], spaces: Space[]): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const spaceMap = new Map(spaces.map((s) => [s.id, s.name]));
  const rows = [
    [
      "ID",
      "Title",
      "Space",
      "Status",
      "Priority",
      "ScheduledDate",
      "ScheduledTime",
      "Deadline",
      "Recurrence",
      "Notes",
    ].join(","),
    ...tasks.map((t) =>
      [
        esc(t.id),
        esc(t.title),
        esc(spaceMap.get(t.spaceId) || ""),
        esc(t.status),
        esc(t.priority),
        esc(t.dueDate || ""),
        esc(t.scheduledTime || ""),
        esc(t.deadline || ""),
        esc(t.recurrence || "none"),
        esc(t.notes || ""),
      ].join(",")
    ),
  ];
  return rows.join("\n");
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function createJsonBackup(params: {
  ownerUid: string;
  ownerEmail: string | null;
  period: string;
  preferences: UserPreferences;
  spaces: Space[];
  tasks: Task[];
}): Promise<MonoBackupPayload> {
  const data: MonoBackupPayload["data"] = {
    preferences: params.preferences,
    spaces: params.spaces.map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description || "",
      position: s.position,
    })),
    tasks: params.tasks.map((t) => ({
      id: t.id,
      title: t.title,
      notes: t.notes || "",
      spaceId: t.spaceId,
      status: t.status,
      priority: t.priority,
      dueDate: t.dueDate || null,
      scheduledTime: t.scheduledTime || null,
      deadline: t.deadline || null,
      subtasks: t.subtasks || [],
      recurrence: t.recurrence || "none",
      starred: Boolean(t.starred),
      archived: Boolean(t.archived),
    })),
  };

  const checksumSha256 = await sha256Hex(JSON.stringify(data));
  return {
    schemaVersion: "1.0",
    backupId: `mono_bk_${Date.now()}`,
    exportedAt: new Date().toISOString(),
    period: params.period,
    ownerUid: params.ownerUid,
    ownerEmail: params.ownerEmail,
    checksumSha256,
    manifest: {
      spacesCount: data.spaces.length,
      tasksCount: data.tasks.length,
    },
    data,
  };
}

export async function parseAndVerifyBackup(
  rawText: string,
  currentUid: string
): Promise<{
  payload: MonoBackupPayload;
  checksumValid: boolean;
  sameOwner: boolean;
}> {
  const parsed = JSON.parse(rawText) as MonoBackupPayload;
  if (
    !parsed ||
    parsed.schemaVersion !== "1.0" ||
    !parsed.data ||
    !Array.isArray(parsed.data.spaces) ||
    !Array.isArray(parsed.data.tasks)
  ) {
    throw new Error("Invalid MONO backup file or unsupported schema version.");
  }

  const expectedHash = await sha256Hex(JSON.stringify(parsed.data));
  return {
    payload: parsed,
    checksumValid: expectedHash === parsed.checksumSha256,
    sameOwner: parsed.ownerUid === currentUid,
  };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}


import { RecurrenceRule, Task } from "@/types/mono";

export function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function todayKey(): string {
  return toDateKey(new Date());
}

export function nowTimeKey(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

export function currentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function addDaysKey(baseKey: string, days: number): string {
  const [y, m, d] = baseKey.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return toDateKey(dt);
}

export function nextRecurrenceDateKey(
  baseKey: string | null | undefined,
  rule: RecurrenceRule | undefined
): string | null {
  if (!rule || rule === "none") return null;
  const start = baseKey || todayKey();
  const [y, m, d] = start.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (rule === "daily") dt.setDate(dt.getDate() + 1);
  else if (rule === "weekly") dt.setDate(dt.getDate() + 7);
  else if (rule === "monthly") dt.setMonth(dt.getMonth() + 1);
  else if (rule === "yearly") dt.setFullYear(dt.getFullYear() + 1);
  return toDateKey(dt);
}

export function formatShortDate(dateKey?: string | null): string {
  if (!dateKey) return "";
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return "";
  const today = todayKey();
  const tomorrow = addDaysKey(today, 1);
  const yesterday = addDaysKey(today, -1);

  if (dateKey === today) return "Today";
  if (dateKey === tomorrow) return "Tomorrow";
  if (dateKey === yesterday) return "Yesterday";

  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(dt);
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(new Date(y, m - 1, 1));
}

export function isTaskOverdue(task: Pick<Task, "dueDate" | "scheduledTime" | "deadline" | "status">): boolean {
  if (task.status === "completed") return false;
  const today = todayKey();
  if (task.deadline && task.deadline < today) return true;
  if (task.dueDate && task.dueDate < today) return true;
  if (task.dueDate === today && task.scheduledTime) {
    return task.scheduledTime < nowTimeKey();
  }
  return false;
}

export function isOverdue(dateKey?: string | null, status?: string): boolean {
  if (!dateKey || status === "completed") return false;
  return dateKey < todayKey();
}

export type UpcomingBucket =
  | "overdue"
  | "today"
  | "tomorrow"
  | "week"
  | "later"
  | "unscheduled";

export function getUpcomingBucket(dateKey?: string | null): UpcomingBucket {
  if (!dateKey) return "unscheduled";
  const today = todayKey();
  const tomorrow = addDaysKey(today, 1);
  const weekEnd = addDaysKey(today, 7);

  if (dateKey < today) return "overdue";
  if (dateKey === today) return "today";
  if (dateKey === tomorrow) return "tomorrow";
  if (dateKey <= weekEnd) return "week";
  return "later";
}

export function getMonthGrid(year: number, monthIndex: number): Array<{
  dateKey: string;
  day: number;
  inMonth: boolean;
}> {
  const firstDay = new Date(year, monthIndex, 1);
  const startWeekday = firstDay.getDay();
  const startDate = new Date(year, monthIndex, 1 - startWeekday);

  const cells: Array<{ dateKey: string; day: number; inMonth: boolean }> = [];
  for (let i = 0; i < 42; i++) {
    const dt = new Date(startDate);
    dt.setDate(startDate.getDate() + i);
    cells.push({
      dateKey: toDateKey(dt),
      day: dt.getDate(),
      inMonth: dt.getMonth() === monthIndex,
    });
  }
  return cells;
}

export function getWeekDates(anchorKey: string): string[] {
  const [y, m, d] = anchorKey.split("-").map(Number);
  const anchor = new Date(y, m - 1, d);
  const sunday = new Date(anchor);
  sunday.setDate(anchor.getDate() - anchor.getDay());
  return Array.from({ length: 7 }, (_, i) => {
    const dt = new Date(sunday);
    dt.setDate(sunday.getDate() + i);
    return toDateKey(dt);
  });
}

export function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function timestampToIso(ts: unknown): string | null {
  if (!ts) return null;
  if (typeof ts === "string") return ts;
  if (ts instanceof Date) return ts.toISOString();
  if (typeof ts === "object" && ts !== null) {
    const maybe = ts as { toDate?: () => Date; seconds?: number };
    if (typeof maybe.toDate === "function") return maybe.toDate().toISOString();
    if (typeof maybe.seconds === "number") {
      return new Date(maybe.seconds * 1000).toISOString();
    }
  }
  return null;
}

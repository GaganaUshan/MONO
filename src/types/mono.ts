import { z } from "zod";

export const TASK_STATUSES = [
  "upcoming",
  "scheduled",
  "in_progress",
  "completed",
] as const;

export const TASK_PRIORITIES = [
  "critical",
  "high",
  "medium",
  "low",
] as const;

export const RECURRENCE_OPTIONS = [
  "none",
  "daily",
  "weekly",
  "monthly",
  "yearly",
] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export type RecurrenceRule = (typeof RECURRENCE_OPTIONS)[number];
export type ThemeMode = "dark" | "light" | "system";

export type NavView =
  | "overview"
  | "inbox"
  | "tasks"
  | "calendar"
  | "finance"
  | "spaces"
  | "insights"
  | "reports"
  | "settings";

export type FinanceType = "expense" | "income";
export type FinanceStatus =
  | "to_be_paid"
  | "to_be_received"
  | "paid"
  | "received"
  | "overdue"
  | "cancelled";

export const FINANCE_STATUS_LABELS: Record<FinanceStatus, string> = {
  to_be_paid: "To be Paid",
  to_be_received: "To be Received",
  paid: "Paid",
  received: "Received",
  overdue: "Overdue",
  cancelled: "Cancelled",
};

export const DEFAULT_FINANCE_CATEGORIES = [
  "Food",
  "Transport",
  "Bills & Utilities",
  "Shopping",
  "Health",
  "Entertainment",
  "Salary",
  "Freelance",
  "Savings",
  "Other",
] as const;

export interface FinanceEntry {
  id: string;
  title: string;
  type: FinanceType;
  amount: number;
  category: string;
  date: string; // YYYY-MM-DD
  status: FinanceStatus;
  notes?: string;
  recurring?: "none" | "daily" | "weekly" | "monthly" | "yearly";
  endDate?: string | null; // Optional range end date (YYYY-MM-DD)
  createdAt?: string;
  updatedAt?: string;
}

export interface FinancePlan {
  monthlyIncome: number;
  savingsTargetPercent: number; // e.g., 20 (%)
  notes?: string;
}

export interface FinanceForecastItem {
  id: string;
  title: string;
  type: FinanceType; // "expense" (future experience / cost) | "income" (expected windfall)
  estimatedAmount: number;
  targetMonth: string; // YYYY-MM
  category: string;
  notes?: string;
  convertedToLedger?: boolean;
}

export interface FinanceEventLineItem {
  id: string;
  title: string;
  amount: number;
  paid: boolean;
  loggedToLedger?: boolean;
}

export interface FinanceEventBudget {
  id: string;
  title: string;
  date?: string | null; // Optional YYYY-MM-DD
  totalBudget: number;
  items: FinanceEventLineItem[];
  createdAt: string;
}

export type NoteVibe = "note" | "poem" | "journal" | "quote" | "idea";
export type NoteFont = "sans" | "serif" | "mono";

export interface Note {
  id: string;
  title: string;
  content: string;
  vibe: NoteVibe;
  font: NoteFont;
  pinned?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
}

export interface Space {
  id: string;
  name: string;
  description?: string;
  position: number;
  color?: string;
}

export interface Task {
  id: string;
  title: string;
  notes?: string;
  spaceId: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate?: string | null; // Scheduled date (YYYY-MM-DD)
  scheduledTime?: string | null; // Scheduled time (HH:MM)
  deadline?: string | null; // Hard deadline (YYYY-MM-DD)
  subtasks?: Subtask[];
  recurrence?: RecurrenceRule;
  recurrenceDays?: number[] | null; // 0=Sun..6=Sat for weekly BYDAY rules
  recurrenceUntil?: string | null; // YYYY-MM-DD end date for recurring series (RRULE UNTIL)
  recurrenceOverrides?: Record<
    string,
    { time?: string | null; cancelled?: boolean; title?: string }
  > | null;
  starred?: boolean;
  reminderMinutes?: number | null; // e.g., 10, 30, 60, 1440
  archived?: boolean;
  syncSource?: "mono" | "google";
  googleAccountId?: string | null;
  googleCalendarId?: string | null;
  googleEventId?: string | null;
  meetingUrl?: string | null; // Google Meet / video conference link
  createdAt?: unknown;
  updatedAt?: unknown;
  completedAt?: unknown;
}

export interface LifeGoalMilestone {
  id: string;
  title: string;
  done: boolean;
}

export interface LifeGoal {
  id: string;
  title: string;
  spaceId: string;
  targetDate?: string | null;
  milestones: LifeGoalMilestone[];
  createdAt: string;
}

export interface UserPreferences {
  theme: ThemeMode;
  accentColor?: string;
  compactMode: boolean;
  defaultPriority: TaskPriority;
  defaultReminderMinutes: number | null;
  incompletePopupEnabled: boolean;
  pushRemindersEnabled: boolean;
  dailyDigestEnabled?: boolean;
  timezone: string;
  syncCompletedToGoogle?: boolean;
  penName?: string;
  tagline?: string;
  onboardingCompleted?: boolean;
  aiCompanionEnabled?: boolean;
  aiCompanionVoice?: "girl" | "boy" | "neutral";
  aiCompanionName?: string;
  aiUserNickname?: string;
  aiAutoSpeak?: boolean;
  aiWakeWordEnabled?: boolean;
  aiVoiceSpeed?: "fast" | "natural";
  lifeGoals?: LifeGoal[];
  financeCategories?: string[];
  financeCurrency?: string;
  financeBudgets?: Record<string, number>;
  financePlan?: FinancePlan;
  financeForecasts?: FinanceForecastItem[];
  financeEvents?: FinanceEventBudget[];
  seenAnnouncements?: Record<string, boolean>;
  monthlyReflections?: Record<string, { reflection: string; nextGoals: string }>;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: "dark",
  accentColor: "#d7ff5f",
  compactMode: false,
  defaultPriority: "medium",
  defaultReminderMinutes: 10,
  incompletePopupEnabled: true,
  pushRemindersEnabled: false,
  dailyDigestEnabled: true,
  timezone: "UTC",
  syncCompletedToGoogle: false,
  monthlyReflections: {},
};

export interface GoogleCalendarItem {
  id: string;
  summary: string;
  primary?: boolean;
  backgroundColor?: string;
  accessRole?: string;
}

export interface SyncConflict {
  id: string;
  taskId: string;
  googleEventId: string;
  calendarId: string;
  monoTitle: string;
  googleTitle: string;
  monoDueDate: string | null;
  googleDueDate: string | null;
  detectedAt: string;
}

export interface SyncLogEntry {
  id: string;
  at: string;
  pushed: number;
  pulled: number;
  deleted: number;
  conflicts: number;
  status: "ok" | "error";
  message?: string;
}

export interface GoogleAccountStatus {
  accountId: string;
  email: string;
  selectedCalendarId: string;
  selectedCalendarName: string;
  spaceId: string | null;
  spaceIds: string[];
  isMain: boolean;
  mirrorToMain: boolean;
  syncTwoWay: boolean;
  lastSyncAt: string | null;
  lastError: string | null;
  calendars: GoogleCalendarItem[];
  conflicts: SyncConflict[];
  history: SyncLogEntry[];
}

export interface GoogleIntegrationStatus {
  configured: boolean;
  missingEnv: string[];
  connected: boolean;
  accounts: GoogleAccountStatus[];
  mainAccountId: string | null;
  email: string | null;
  selectedCalendarId: string | null;
  selectedCalendarName: string | null;
  syncTwoWay: boolean;
  lastSyncAt: string | null;
  lastError: string | null;
  calendars: GoogleCalendarItem[];
  conflicts: SyncConflict[];
  history: SyncLogEntry[];
}

export const subtaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  completed: z.boolean(),
});

export const taskInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Task title is required.")
    .max(280, "Task title must be 280 characters or fewer."),
  notes: z.string().max(2000, "Notes must be 2,000 characters or fewer.").optional(),
  spaceId: z.string().min(1, "Please choose a space."),
  status: z.enum(TASK_STATUSES),
  priority: z.enum(TASK_PRIORITIES),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date format.")
    .nullable()
    .optional(),
  scheduledTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "Invalid time format.")
    .nullable()
    .optional(),
  deadline: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid deadline format.")
    .nullable()
    .optional(),
  subtasks: z.array(subtaskSchema).max(30).optional(),
  recurrence: z.enum(RECURRENCE_OPTIONS).optional(),
  starred: z.boolean().optional(),
  reminderMinutes: z.number().int().min(0).max(10080).nullable().optional(),
});

export const spaceInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Space name is required.")
    .max(80, "Space name must be 80 characters or fewer."),
  description: z.string().max(240).optional(),
});

export const STATUS_LABELS: Record<TaskStatus, string> = {
  upcoming: "Upcoming",
  scheduled: "Scheduled",
  in_progress: "In Progress",
  completed: "Completed",
};

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
};

export const PRIORITY_ORDER: Record<TaskPriority, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export const RECURRENCE_LABELS: Record<RecurrenceRule, string> = {
  none: "Does not repeat",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  yearly: "Yearly",
};

export interface MonoBackupPayload {
  schemaVersion: "1.0";
  backupId: string;
  exportedAt: string;
  period: string;
  ownerUid: string;
  ownerEmail: string | null;
  checksumSha256: string;
  manifest: {
    spacesCount: number;
    tasksCount: number;
  };
  data: {
    preferences: UserPreferences;
    spaces: Array<{
      id: string;
      name: string;
      description?: string;
      position: number;
    }>;
    tasks: Array<{
      id: string;
      title: string;
      notes?: string;
      spaceId: string;
      status: TaskStatus;
      priority: TaskPriority;
      dueDate?: string | null;
      scheduledTime?: string | null;
      deadline?: string | null;
      subtasks?: Subtask[];
      recurrence?: RecurrenceRule;
      starred?: boolean;
      archived?: boolean;
    }>;
  };
}

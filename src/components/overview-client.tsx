"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Feather,
  FolderKanban,
  HelpCircle,
  Home,
  Inbox,
  LayoutDashboard,
  ListTodo,
  LogOut,
  MailCheck,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import { auth, db } from "@/lib/firebase";
import { formatFirebaseError } from "@/lib/firebase-errors";
import { applyAccentVariables } from "@/lib/theme-utils";
import {
  addDaysKey,
  currentMonthKey,
  getGreeting,
  getUpcomingBucket,
  isTaskOverdue,
  nextRecurrenceDateKey,
  timestampToIso,
  todayKey,
  UpcomingBucket,
} from "@/lib/date-utils";
import {
  DEFAULT_PREFERENCES,
  FinanceEntry,
  GoogleIntegrationStatus,
  MonoBackupPayload,
  NavView,
  PRIORITY_LABELS,
  PRIORITY_ORDER,
  RecurrenceRule,
  Space,
  Subtask,
  TASK_PRIORITIES,
  Task,
  TaskPriority,
  TaskStatus,
  UserPreferences,
  taskInputSchema,
} from "@/types/mono";
import { CalendarView } from "./calendar-view";
import { FinanceView } from "./finance-view";
import { GuideModal } from "./guide-modal";
import { InsightsView } from "./insights-view";
import { LoadingScreen } from "./loading-screen";
import { MonoLogo } from "./mono-logo";
import { NotesInboxView } from "./notes-inbox-view";
import { OnboardingModal } from "./onboarding-modal";
import { ReportsView } from "./reports-view";
import { SettingsView } from "./settings-view";
import { SpacesView } from "./spaces-view";
import { TaskDrawer } from "./task-drawer";
import { TaskRow } from "./task-row";
import { TasksTab, TasksView } from "./tasks-view";
import { UpdateAnnouncementModal } from "./update-announcement-modal";
import { MinoFaceIcon, VoiceCompanion } from "./voice-companion";

interface ToastState {
  type: "success" | "error";
  text: string;
}

const NAV_ITEMS: Array<{
  id: NavView;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "inbox", label: "Notes", icon: Feather },
  { id: "tasks", label: "Tasks", icon: ListTodo },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "finance", label: "Finance", icon: Wallet },
  { id: "spaces", label: "Spaces", icon: FolderKanban },
  { id: "insights", label: "Insights", icon: BarChart3 },
  { id: "reports", label: "Reports", icon: Archive },
  { id: "settings", label: "Settings", icon: Settings },
];

const MOBILE_PRIMARY_NAV: NavView[] = [
  "overview",
  "tasks",
  "calendar",
  "inbox",
];

const MOBILE_MORE_VIEWS: NavView[] = [
  "finance",
  "spaces",
  "insights",
  "reports",
  "settings",
];

export function OverviewClient() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const [spaces, setSpaces] = useState<Space[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [financeEntries, setFinanceEntries] = useState<FinanceEntry[]>([]);
  const [financeLoading, setFinanceLoading] = useState(false);
  const [photoURL, setPhotoURL] = useState<string | null>(null);
  const [userDocLoaded, setUserDocLoaded] = useState(false);
  const [tasksLoaded, setTasksLoaded] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [forceOnboarding, setForceOnboarding] = useState(false);
  const [announcementDismissed, setAnnouncementDismissed] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem("mono_seen_announcement_finance_v1") === "1";
    } catch {
      return false;
    }
  });
  const [autoOpenMino, setAutoOpenMino] = useState(false);
  const [minoOpenSignal, setMinoOpenSignal] = useState(0);
  const [notesRefreshKey, setNotesRefreshKey] = useState(0);
  const [mobileAddOpen, setMobileAddOpen] = useState(false);
  const [mobileAddTime, setMobileAddTime] = useState("");
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [preferences, setPreferences] =
    useState<UserPreferences>(DEFAULT_PREFERENCES);

  const [activeView, setActiveView] = useState<NavView>("overview");
  const [tasksTab, setTasksTab] = useState<TasksTab>("upcoming");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [selectedSpaceId, setSelectedSpaceId] = useState<string | null>(null);
  const [overviewFilter, setOverviewFilter] = useState<
    "open" | "in_progress" | "completed" | "all"
  >("open");
  const [searchQuery, setSearchQuery] = useState("");

  // Quick Add state
  const [quickTitle, setQuickTitle] = useState("");
  const [quickSpaceId, setQuickSpaceId] = useState("");
  const [quickPriority, setQuickPriority] = useState<TaskPriority>("medium");
  const [quickDueDate, setQuickDueDate] = useState("");
  const [quickDeadline, setQuickDeadline] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Task Drawer & Overdue Popup
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [showOverduePopup, setShowOverduePopup] = useState(false);
  const popupShownRef = useRef(false);

  // Feedback & Banners
  const [toast, setToast] = useState<ToastState | null>(null);
  const [dataError, setDataError] = useState("");
  const [verificationSent, setVerificationSent] = useState(false);

  // Google Calendar Top-Bar Sync State
  const [googleStatus, setGoogleStatus] =
    useState<GoogleIntegrationStatus | null>(null);
  const [syncingCalendar, setSyncingCalendar] = useState(false);
  const [pendingDeleteSync, setPendingDeleteSync] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const quickAddInputRef = useRef<HTMLInputElement | null>(null);

  const seededSpacesRef = useRef(false);

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Handle OAuth callback query parameters
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get("view") as NavView | null;
    if (viewParam && NAV_ITEMS.some((i) => i.id === viewParam)) {
      setActiveView(viewParam);
    }
    if (params.get("mino") === "1") {
      setAutoOpenMino(true);
    }
    if (params.get("quickadd") === "1") {
      setActiveView("overview");
      setTimeout(() => quickAddInputRef.current?.focus(), 350);
    }
    if (params.get("google") === "connected") {
      setToast({ type: "success", text: "Google Calendar connected!" });
    } else if (params.get("googleError")) {
      setToast({
        type: "error",
        text: params.get("googleError") || "Google connection failed.",
      });
    }
    if (
      params.has("view") ||
      params.has("mino") ||
      params.has("quickadd") ||
      params.has("google") ||
      params.has("googleError")
    ) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  // Theme & custom accent color application
  useEffect(() => {
    const root = document.documentElement;
    let resolved: "dark" | "light" = "dark";
    if (preferences.theme === "system") {
      resolved = window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    } else {
      resolved = preferences.theme;
    }
    root.dataset.theme = resolved;
    applyAccentVariables(root, preferences.accentColor, resolved);
  }, [preferences.theme, preferences.accentColor]);

  // Press "/" anywhere outside inputs to jump to Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA" &&
        document.activeElement?.tagName !== "SELECT"
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const refreshGoogleStatus = useCallback(async (currentUser: User) => {
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch("/api/integrations/google/status", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as GoogleIntegrationStatus;
      setGoogleStatus(data);
    } catch {
      // Non-blocking background check
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    refreshGoogleStatus(user);
  }, [user, refreshGoogleStatus]);

  const loadFinanceEntries = useCallback(async (u: User) => {
    setFinanceLoading(true);
    try {
      const token = await u.getIdToken();
      const res = await fetch("/api/finance", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { entries?: FinanceEntry[] };
      setFinanceEntries(data.entries || []);
    } catch {
      // non-blocking
    } finally {
      setFinanceLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    loadFinanceEntries(user);
  }, [user, loadFinanceEntries]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (current) => {
      setUser(current);
      setReady(true);
      if (!current) {
        router.replace("/login");
      }
    });
    return unsubscribe;
  }, [router]);

  useEffect(() => {
    if (!user) return;
    setDataError("");
    const base = doc(db, "users", user.uid);

    const offUser = onSnapshot(
      base,
      (snap) => {
        const data = snap.data();
        if (typeof data?.photoURL === "string" && data.photoURL) {
          setPhotoURL(data.photoURL);
        } else if (data && "photoURL" in data) {
          setPhotoURL(null);
        } else if (user.photoURL) {
          setPhotoURL(user.photoURL);
        }
        if (data?.preferences) {
          const prefs = {
            ...DEFAULT_PREFERENCES,
            ...data.preferences,
            timezone:
              data.preferences.timezone ||
              data.timezone ||
              Intl.DateTimeFormat().resolvedOptions().timeZone ||
              "UTC",
          } as UserPreferences;
          setPreferences(prefs);
          setQuickPriority(prefs.defaultPriority || "medium");
        }
        setUserDocLoaded(true);
      },
      () => {
        setUserDocLoaded(true);
      }
    );

    const offSpaces = onSnapshot(
      query(collection(base, "spaces"), orderBy("position")),
      async (snap) => {
        const next = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as Space
        );

        if (next.length === 0 && !seededSpacesRef.current) {
          seededSpacesRef.current = true;
          try {
            const batch = writeBatch(db);
            batch.set(doc(base, "spaces", "personal"), {
              name: "Personal",
              position: 0,
              createdAt: serverTimestamp(),
            });
            batch.set(doc(base, "spaces", "work"), {
              name: "Work",
              position: 1,
              createdAt: serverTimestamp(),
            });
            await batch.commit();
          } catch (err) {
            setDataError(formatFirebaseError(err));
          }
          return;
        }

        setSpaces(next);
        setQuickSpaceId((current) =>
          next.some((s) => s.id === current) ? current : next[0]?.id || ""
        );
        setSelectedSpaceId((current) =>
          current && next.some((s) => s.id === current)
            ? current
            : next[0]?.id || null
        );
      },
      (err) => setDataError(formatFirebaseError(err))
    );

    const offTasks = onSnapshot(
      query(collection(base, "tasks"), orderBy("createdAt", "desc")),
      (snap) => {
        const next = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: String(data.title || ""),
            notes: typeof data.notes === "string" ? data.notes : "",
            spaceId: String(data.spaceId || ""),
            status: (data.status as TaskStatus) || "upcoming",
            priority: (data.priority as TaskPriority) || "medium",
            dueDate: typeof data.dueDate === "string" ? data.dueDate : null,
            scheduledTime:
              typeof data.scheduledTime === "string" ? data.scheduledTime : null,
            deadline: typeof data.deadline === "string" ? data.deadline : null,
            subtasks: Array.isArray(data.subtasks) ? (data.subtasks as Subtask[]) : [],
            recurrence: (data.recurrence as RecurrenceRule) || "none",
            recurrenceDays: Array.isArray(data.recurrenceDays)
              ? (data.recurrenceDays as number[])
              : null,
            recurrenceUntil:
              typeof data.recurrenceUntil === "string"
                ? data.recurrenceUntil
                : null,
            recurrenceOverrides:
              data.recurrenceOverrides &&
              typeof data.recurrenceOverrides === "object"
                ? (data.recurrenceOverrides as Task["recurrenceOverrides"])
                : null,
            starred: Boolean(data.starred),
            reminderMinutes:
              typeof data.reminderMinutes === "number"
                ? data.reminderMinutes
                : null,
            archived: Boolean(data.archived),
            syncSource: data.syncSource === "google" ? "google" : "mono",
            googleAccountId:
              typeof data.googleAccountId === "string"
                ? data.googleAccountId
                : null,
            googleCalendarId:
              typeof data.googleCalendarId === "string"
                ? data.googleCalendarId
                : null,
            googleEventId:
              typeof data.googleEventId === "string" ? data.googleEventId : null,
            meetingUrl:
              typeof data.meetingUrl === "string" ? data.meetingUrl : null,
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
            completedAt: data.completedAt,
          } satisfies Task;
        });
        setTasks(next);
        setTasksLoaded(true);
      },
      (err) => {
        setDataError(formatFirebaseError(err));
        setTasksLoaded(true);
      }
    );

    return () => {
      offUser();
      offSpaces();
      offTasks();
    };
  }, [user]);

  const today = todayKey();
  const tomorrow = addDaysKey(today, 1);

  const activeTasks = useMemo(
    () => tasks.filter((t) => !t.archived),
    [tasks]
  );

  const overdueTasks = useMemo(
    () => activeTasks.filter((t) => isTaskOverdue(t)),
    [activeTasks]
  );

  // Show incomplete task check-in once per session when overdue items exist
  useEffect(() => {
    if (
      ready &&
      user &&
      !popupShownRef.current &&
      preferences.incompletePopupEnabled &&
      overdueTasks.length > 0
    ) {
      popupShownRef.current = true;
      setShowOverduePopup(true);
    }
  }, [ready, user, preferences.incompletePopupEnabled, overdueTasks.length]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeTasks;
    return activeTasks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.notes && t.notes.toLowerCase().includes(q))
    );
  }, [activeTasks, searchQuery]);

  const stats = useMemo(() => {
    const open = activeTasks.filter((t) => t.status !== "completed");
    const completed = activeTasks.filter((t) => t.status === "completed");
    const inProgress = open.filter((t) => t.status === "in_progress");
    const dueToday = open.filter((t) => t.dueDate === today);
    const inbox = open.filter((t) => !t.dueDate && t.status === "upcoming");
    const completionPct = activeTasks.length
      ? Math.round((completed.length / activeTasks.length) * 100)
      : 0;

    return {
      openCount: open.length,
      completedCount: completed.length,
      inProgressCount: inProgress.length,
      dueTodayCount: dueToday.length,
      inboxCount: inbox.length,
      overdueCount: overdueTasks.length,
      completionPct,
    };
  }, [activeTasks, today, overdueTasks.length]);

  const pendingSyncCount = useMemo(() => {
    if (!googleStatus?.connected) return 0;
    const lastSyncMs = googleStatus.lastSyncAt
      ? new Date(googleStatus.lastSyncAt).getTime()
      : 0;
    let count = pendingDeleteSync;
    for (const t of activeTasks) {
      if (!t.dueDate) continue;
      if (!t.googleEventId) {
        count++;
        continue;
      }
      const updatedIso = timestampToIso(t.updatedAt);
      if (
        updatedIso &&
        lastSyncMs &&
        new Date(updatedIso).getTime() > lastSyncMs + 2000
      ) {
        count++;
      }
    }
    return count;
  }, [googleStatus, activeTasks, pendingDeleteSync]);

  if (!ready || !user) {
    return <LoadingScreen label="Syncing your MONO workspace…" />;
  }

  const updatePreferences = async (patch: Partial<UserPreferences>) => {
    const next = { ...preferences, ...patch };
    setPreferences(next);
    try {
      await setDoc(
        doc(db, "users", user.uid),
        { preferences: next, updatedAt: serverTimestamp() },
        { merge: true }
      );
    } catch (err) {
      showToast("error", formatFirebaseError(err));
    }
  };

  const createTask = async (payload: {
    title: string;
    spaceId: string;
    priority: TaskPriority;
    dueDate?: string | null;
    deadline?: string | null;
    scheduledTime?: string | null;
    status?: TaskStatus;
    notes?: string;
    subtasks?: Subtask[];
    recurrence?: RecurrenceRule;
    reminderMinutes?: number | null;
  }) => {
    const status: TaskStatus =
      payload.status || (payload.dueDate ? "scheduled" : "upcoming");

    const parsed = taskInputSchema.safeParse({
      title: payload.title,
      notes: payload.notes || "",
      spaceId: payload.spaceId,
      priority: payload.priority,
      status,
      dueDate: payload.dueDate || null,
      scheduledTime: payload.scheduledTime || null,
      deadline: payload.deadline || null,
      subtasks: payload.subtasks || [],
      recurrence: payload.recurrence || "none",
      reminderMinutes:
        payload.reminderMinutes !== undefined
          ? payload.reminderMinutes
          : preferences.defaultReminderMinutes,
    });

    if (!parsed.success) {
      throw new Error(parsed.error.issues[0]?.message || "Invalid task.");
    }

    await addDoc(collection(db, "users", user.uid, "tasks"), {
      title: parsed.data.title,
      notes: parsed.data.notes || "",
      spaceId: parsed.data.spaceId,
      status: parsed.data.status,
      priority: parsed.data.priority,
      dueDate: parsed.data.dueDate || null,
      scheduledTime: parsed.data.scheduledTime || null,
      deadline: parsed.data.deadline || null,
      subtasks: parsed.data.subtasks || [],
      recurrence: parsed.data.recurrence || "none",
      starred: false,
      reminderMinutes: parsed.data.reminderMinutes ?? null,
      archived: false,
      syncSource: "mono",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  };

  const handleQuickAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim() || !quickSpaceId) return;
    setSubmitting(true);
    try {
      await createTask({
        title: quickTitle,
        spaceId: quickSpaceId,
        priority: quickPriority,
        dueDate: quickDueDate || null,
        deadline: quickDeadline || null,
      });
      setQuickTitle("");
      setQuickDueDate("");
      setQuickDeadline("");
      setQuickPriority(preferences.defaultPriority || "medium");
      showToast("success", "Task added.");
    } catch (err) {
      showToast("error", formatFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleTask = async (task: Task) => {
    const completing = task.status !== "completed";
    const nextStatus: TaskStatus = completing
      ? "completed"
      : task.dueDate
        ? "scheduled"
        : "upcoming";
    try {
      await updateDoc(doc(db, "users", user.uid, "tasks", task.id), {
        status: nextStatus,
        completedAt: completing ? serverTimestamp() : null,
      });

      if (
        completing &&
        task.recurrence &&
        task.recurrence !== "none" &&
        task.syncSource !== "google"
      ) {
        const nextDue = nextRecurrenceDateKey(task.dueDate, task.recurrence);
        await createTask({
          title: task.title,
          notes: task.notes || "",
          spaceId: task.spaceId,
          priority: task.priority,
          dueDate: nextDue,
          scheduledTime: task.scheduledTime || null,
          recurrence: task.recurrence,
          status: nextDue ? "scheduled" : "upcoming",
          subtasks: (task.subtasks || []).map((s) => ({
            ...s,
            completed: false,
          })),
        });
        showToast(
          "success",
          `Completed! Next ${task.recurrence} occurrence scheduled for ${nextDue}.`
        );
      }
    } catch (err) {
      showToast("error", formatFirebaseError(err));
    }
  };

  const handleToggleStar = async (task: Task) => {
    try {
      await updateDoc(doc(db, "users", user.uid, "tasks", task.id), {
        starred: !task.starred,
      });
    } catch (err) {
      showToast("error", formatFirebaseError(err));
    }
  };

  const handleChangeTaskStatus = async (task: Task, status: TaskStatus) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, "users", user.uid, "tasks", task.id), {
        status,
        completedAt: status === "completed" ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      showToast("error", formatFirebaseError(err));
    }
  };

  const handleSaveTask = async (
    taskId: string,
    updates: {
      title: string;
      notes: string;
      spaceId: string;
      status: TaskStatus;
      priority: TaskPriority;
      dueDate: string | null;
      scheduledTime: string | null;
      deadline: string | null;
      subtasks: Subtask[];
      recurrence: RecurrenceRule;
      reminderMinutes: number | null;
      starred: boolean;
    }
  ) => {
    try {
      await updateDoc(doc(db, "users", user.uid, "tasks", taskId), {
        ...updates,
        completedAt: updates.status === "completed" ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      });
      showToast("success", "Changes saved.");
    } catch (err) {
      const msg = formatFirebaseError(err);
      showToast("error", msg);
      throw new Error(msg);
    }
  };

  const handleDuplicateTask = async (task: Task) => {
    try {
      await createTask({
        title: `${task.title} (copy)`,
        notes: task.notes || "",
        spaceId: task.spaceId,
        priority: task.priority,
        dueDate: task.dueDate || null,
        scheduledTime: task.scheduledTime || null,
        deadline: task.deadline || null,
        subtasks: (task.subtasks || []).map((s) => ({ ...s, completed: false })),
        recurrence: task.recurrence || "none",
      });
      showToast("success", "Task duplicated.");
    } catch (err) {
      showToast("error", formatFirebaseError(err));
    }
  };

  const handleDeleteTask = async (task: Task) => {
    try {
      await deleteDoc(doc(db, "users", user.uid, "tasks", task.id));
      showToast("success", `Deleted "${task.title}".`);
      if (task.googleEventId && googleStatus?.connected) {
        setPendingDeleteSync((n) => n + 1);
        // Immediately propagate deletion to Google Calendar in the background
        user
          .getIdToken()
          .then((token) =>
            fetch("/api/integrations/google/sync", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                timezone: preferences.timezone,
                accountId: task.googleAccountId || undefined,
              }),
            })
          )
          .then((res) => {
            if (res.ok) {
              setPendingDeleteSync((n) => Math.max(0, n - 1));
              refreshGoogleStatus(user).catch(() => null);
            }
          })
          .catch(() => null);
      }
    } catch (err) {
      showToast("error", formatFirebaseError(err));
    }
  };

  const handleQuickCalendarSync = async (
    accountId?: string,
    label?: string
  ) => {
    if (!googleStatus?.connected) {
      setActiveView("settings");
      return;
    }
    setSyncingCalendar(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/integrations/google/sync", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          timezone: preferences.timezone,
          accountId: accountId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Sync failed.");
      if (!accountId) setPendingDeleteSync(0);
      await refreshGoogleStatus(user);
      showToast(
        "success",
        `${label || "Calendars"} synced: ${data.log.pushed} pushed, ${data.log.pulled} pulled${
          data.log.deleted ? `, ${data.log.deleted} removed` : ""
        }.`
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Calendar sync failed."
      );
    } finally {
      setSyncingCalendar(false);
    }
  };

  const handleConnectGoogleForSpace = async (spaceId: string) => {
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/integrations/google/connect", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ spaceId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not start Google OAuth.");
      window.location.assign(data.url);
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Could not connect Google account."
      );
    }
  };

  const handleScheduleTask = async (
    taskId: string,
    dueDate: string,
    scheduledTime?: string | null
  ) => {
    try {
      const payload: Record<string, unknown> = {
        dueDate,
        status: "scheduled",
        updatedAt: serverTimestamp(),
      };
      if (scheduledTime !== undefined) {
        payload.scheduledTime = scheduledTime;
      }
      await updateDoc(doc(db, "users", user.uid, "tasks", taskId), payload);
      showToast(
        "success",
        scheduledTime
          ? `Rescheduled to ${dueDate} at ${scheduledTime}.`
          : scheduledTime === null
            ? `Moved to ${dueDate} (All day).`
            : `Scheduled for ${dueDate}.`
      );
    } catch (err) {
      showToast("error", formatFirebaseError(err));
    }
  };

  const handleCreateSpace = async (name: string, description: string) => {
    try {
      const nextPos =
        spaces.reduce((max, s) => Math.max(max, s.position ?? 0), -1) + 1;
      const ref = await addDoc(collection(db, "users", user.uid, "spaces"), {
        name,
        description,
        position: nextPos,
        createdAt: serverTimestamp(),
      });
      setSelectedSpaceId(ref.id);
      showToast("success", `Space "${name}" created.`);
    } catch (err) {
      const msg = formatFirebaseError(err);
      showToast("error", msg);
      throw new Error(msg);
    }
  };

  const handleRenameSpace = async (spaceId: string, name: string) => {
    try {
      await updateDoc(doc(db, "users", user.uid, "spaces", spaceId), {
        name,
      });
      showToast("success", "Space renamed.");
    } catch (err) {
      const msg = formatFirebaseError(err);
      showToast("error", msg);
      throw new Error(msg);
    }
  };

  const handleDeleteSpace = async (
    space: Space,
    action: { mode: "move"; targetSpaceId: string } | { mode: "delete" }
  ) => {
    try {
      const batch = writeBatch(db);
      const affected = tasks.filter((t) => t.spaceId === space.id);
      for (const t of affected) {
        const ref = doc(db, "users", user.uid, "tasks", t.id);
        if (action.mode === "move") {
          batch.update(ref, {
            spaceId: action.targetSpaceId,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.delete(ref);
        }
      }
      batch.delete(doc(db, "users", user.uid, "spaces", space.id));
      await batch.commit();

      if (selectedSpaceId === space.id) {
        const remaining = spaces.find((s) => s.id !== space.id);
        setSelectedSpaceId(remaining?.id || null);
      }
      showToast("success", `Deleted space "${space.name}".`);
    } catch (err) {
      showToast("error", formatFirebaseError(err));
    }
  };

  const handleRestoreBackup = async (payload: MonoBackupPayload) => {
    const existingSpaceIds = new Set(spaces.map((s) => s.id));
    const existingTaskIds = new Set(tasks.map((t) => t.id));
    const batch = writeBatch(db);

    for (const s of payload.data.spaces) {
      if (!existingSpaceIds.has(s.id)) {
        batch.set(doc(db, "users", user.uid, "spaces", s.id), {
          name: s.name,
          description: s.description || "",
          position: s.position ?? 0,
          createdAt: serverTimestamp(),
        });
      }
    }

    for (const t of payload.data.tasks) {
      if (!existingTaskIds.has(t.id)) {
        batch.set(doc(db, "users", user.uid, "tasks", t.id), {
          title: t.title,
          notes: t.notes || "",
          spaceId: t.spaceId || spaces[0]?.id || "personal",
          status: t.status,
          priority: t.priority,
          dueDate: t.dueDate || null,
          scheduledTime: t.scheduledTime || null,
          deadline: t.deadline || null,
          subtasks: t.subtasks || [],
          recurrence: t.recurrence || "none",
          starred: Boolean(t.starred),
          archived: Boolean(t.archived),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
    showToast("success", "Backup restored without duplicating existing items.");
  };

  const handleArchiveOldCompleted = async (): Promise<number> => {
    const thisMonth = currentMonthKey();
    const candidates = tasks.filter(
      (t) =>
        !t.archived &&
        t.status === "completed" &&
        (!t.dueDate || t.dueDate.slice(0, 7) < thisMonth)
    );
    if (candidates.length === 0) return 0;

    const batch = writeBatch(db);
    for (const t of candidates) {
      batch.update(doc(db, "users", user.uid, "tasks", t.id), {
        archived: true,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return candidates.length;
  };

  const handleResendVerification = async () => {
    try {
      await sendEmailVerification(user);
      setVerificationSent(true);
      showToast("success", "Verification email sent.");
    } catch (err) {
      showToast("error", formatFirebaseError(err));
    }
  };

  const handleCreateFinanceEntry = async (
    payload: Omit<FinanceEntry, "id" | "createdAt" | "updatedAt">
  ) => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/finance", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        entry?: FinanceEntry;
        entries?: FinanceEntry[];
        error?: string;
      };
      const added =
        Array.isArray(data.entries) && data.entries.length > 0
          ? data.entries
          : data.entry
            ? [data.entry]
            : [];
      if (!res.ok || added.length === 0) {
        throw new Error(data.error || "Could not save finance entry.");
      }
      setFinanceEntries((prev) =>
        [...added, ...prev].sort((a, b) => b.date.localeCompare(a.date))
      );
      showToast(
        "success",
        added.length > 1
          ? `Saved ${added.length} recurring entries for "${added[0].title}".`
          : `Saved "${added[0].title}".`
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Could not save finance entry."
      );
    }
  };

  const handleUpdateFinanceEntry = async (
    id: string,
    patch: Partial<FinanceEntry>
  ) => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/finance", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id, ...patch }),
      });
      if (!res.ok) throw new Error("Could not update finance entry.");
      setFinanceEntries((prev) =>
        prev
          .map((e) => (e.id === id ? { ...e, ...patch } : e))
          .sort((a, b) => b.date.localeCompare(a.date))
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Could not update finance entry."
      );
    }
  };

  const handleDeleteFinanceEntry = async (id: string) => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/finance?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Could not delete finance entry.");
      setFinanceEntries((prev) => prev.filter((e) => e.id !== id));
      showToast("success", "Finance entry deleted.");
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Could not delete finance entry."
      );
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    router.replace("/login");
  };

  const navCounts: Partial<Record<NavView, number>> = {
    overview: stats.openCount,
    inbox: stats.inboxCount,
    tasks: stats.openCount,
    calendar: stats.dueTodayCount,
    spaces: spaces.length,
  };

  const viewTitles: Record<NavView, { title: string; subtitle: string }> = {
    overview: {
      title: `${getGreeting()}, ${user.displayName || "there"}.`,
      subtitle: "One clear view of what needs your attention today.",
    },
    inbox: {
      title: "Notes & Studio",
      subtitle:
        "A calm writing space for notes, journals, and poetry — with Spotify-style Share Cards and Task Inbox.",
    },
    tasks: {
      title: "Tasks",
      subtitle:
        "Filter by upcoming dates, priority, overdue, ongoing, or completed — with instant search.",
    },
    calendar: {
      title: "Calendar",
      subtitle: "Month, week, day, and agenda views — including synced Google events.",
    },
    finance: {
      title: "Finance",
      subtitle:
        "Track expenses, income, pending bills, calendar cashflow, Kanban statuses, and weekly/monthly/yearly reports.",
    },
    spaces: {
      title: "Spaces",
      subtitle: "Organize areas of your life without clutter.",
    },
    insights: {
      title: "Insights",
      subtitle: "Actionable completion trends across spaces, priorities, and days.",
    },
    reports: {
      title: "Archive & Reports",
      subtitle: "Export monthly PDF reports, checksum-verified backups, and restore points.",
    },
    settings: {
      title: "Settings",
      subtitle: "Profile, themes, preferences, and Google Calendar integration.",
    },
  };

  const overviewTasks = filteredTasks
    .filter((t) => {
      if (overviewFilter === "open") return t.status !== "completed";
      if (overviewFilter === "in_progress") return t.status === "in_progress";
      if (overviewFilter === "completed") return t.status === "completed";
      return true;
    })
    .sort((a, b) => {
      if (a.status === "completed" && b.status !== "completed") return 1;
      if (a.status !== "completed" && b.status === "completed") return -1;
      if (Boolean(a.starred) !== Boolean(b.starred)) return a.starred ? -1 : 1;
      return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    });

  const highPriorityFocus = filteredTasks.filter(
    (t) =>
      t.status !== "completed" &&
      (t.priority === "critical" || t.priority === "high")
  );

  const inboxTasks = filteredTasks.filter(
    (t) => t.status !== "completed" && !t.dueDate && t.status === "upcoming"
  );

  const userInitial = (user.displayName || user.email || "M")[0].toUpperCase();

  return (
    <main
      className={`app-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""} ${
        preferences.compactMode ? "compact-mode" : ""
      }`}
    >
      {/* Desktop Collapsible Sidebar */}
      <aside className="sidebar no-print">
        <div className="sidebar-header">
          {!sidebarCollapsed && (
            <div className="brand-row">
              <MonoLogo size={38} />
              <span className="brand">MONO</span>
            </div>
          )}
          <button
            type="button"
            className="btn-icon"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen size={16} />
            ) : (
              <PanelLeftClose size={16} />
            )}
          </button>
        </div>

        <div className="sidebar-scroll">
          <nav className="sidebar-nav" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const badge = navCounts[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-item ${activeView === item.id ? "active" : ""}`}
                  onClick={() => setActiveView(item.id)}
                  title={item.label}
                >
                  <span className="nav-item-left">
                    <Icon size={16} className="nav-icon" />
                    {!sidebarCollapsed && (
                      <span className="nav-item-label">{item.label}</span>
                    )}
                  </span>
                  {!sidebarCollapsed && typeof badge === "number" && badge > 0 && (
                    <span className="nav-badge">{badge}</span>
                  )}
                </button>
              );
            })}
          </nav>

          {!sidebarCollapsed && (
            <>
              <div className="sidebar-section-label">
                <span>Spaces</span>
                <button
                  type="button"
                  className="btn-icon"
                  style={{ padding: 3 }}
                  onClick={() => setActiveView("spaces")}
                  aria-label="Manage spaces"
                  title="Manage spaces"
                >
                  <Plus size={13} />
                </button>
              </div>

              <div className="sidebar-spaces">
                {spaces.map((space) => {
                  const count = activeTasks.filter(
                    (t) => t.spaceId === space.id && t.status !== "completed"
                  ).length;
                  const isSelected =
                    activeView === "spaces" && selectedSpaceId === space.id;
                  return (
                    <button
                      key={space.id}
                      type="button"
                      className={`nav-item ${isSelected ? "active" : ""}`}
                      onClick={() => {
                        setSelectedSpaceId(space.id);
                        setActiveView("spaces");
                      }}
                    >
                      <span className="nav-item-left">
                        <span
                          className="space-dot"
                          style={{
                            background: isSelected
                              ? "var(--accent)"
                              : "var(--muted)",
                          }}
                        />
                        <span className="nav-item-label">{space.name}</span>
                      </span>
                      <span className="nav-badge">{count}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="sidebar-footer">
          {!sidebarCollapsed && (
            <div className="user-pill">
              <div className="user-avatar">
                {photoURL ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photoURL} alt={user.displayName || "Profile"} />
                ) : (
                  userInitial
                )}
              </div>
              <div className="user-meta">
                <div className="user-name">{user.displayName || "MONO User"}</div>
                <div className="user-email">
                  {preferences.tagline?.trim() || user.email}
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            className="nav-item"
            onClick={handleSignOut}
            title="Sign out"
          >
            <span className="nav-item-left">
              <LogOut size={15} />
              {!sidebarCollapsed && <span>Sign out</span>}
            </span>
          </button>
        </div>
      </aside>

      {/* Mobile Topbar — Clean Native App Header with Sidebar Drawer Trigger */}
      <header className="mobile-topbar no-print">
        <div className="mobile-topbar-row">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              type="button"
              className="mobile-icon-btn"
              onClick={() => setMobileMoreOpen(true)}
              aria-label="Open sidebar menu"
              title="Open sidebar"
            >
              <Menu size={19} strokeWidth={2} />
            </button>
            <button
              type="button"
              className="brand-row"
              style={{ background: "transparent", border: 0, padding: 0 }}
              onClick={() => setActiveView("overview")}
            >
              <MonoLogo size={28} />
              <span className="brand" style={{ fontSize: 18 }}>
                MONO
              </span>
            </button>
          </div>

          <div className="mobile-topbar-actions">
            <button
              type="button"
              className="mobile-icon-btn"
              style={
                activeView === "inbox"
                  ? { color: "var(--accent-text)", borderColor: "var(--accent-border)" }
                  : undefined
              }
              onClick={() => {
                setMobileMoreOpen(false);
                setActiveView("inbox");
              }}
              aria-label="Open Diary and Notes"
              title="Diary & Notes"
            >
              <Feather size={18} strokeWidth={activeView === "inbox" ? 2.2 : 1.85} />
            </button>

            <button
              type="button"
              className={`mobile-icon-btn ${
                pendingSyncCount > 0 ? "needs-sync" : ""
              }`}
              onClick={() => handleQuickCalendarSync()}
              disabled={syncingCalendar}
              aria-label="Sync Google Calendar"
              title={
                googleStatus?.connected
                  ? pendingSyncCount > 0
                    ? `${pendingSyncCount} change(s) need sync`
                    : "Calendar synced — tap to sync"
                  : "Connect Google Calendar"
              }
            >
              <RefreshCw
                size={18}
                strokeWidth={1.9}
                className={syncingCalendar ? "spin" : ""}
              />
              {googleStatus?.connected && (
                <span
                  className={`mobile-sync-indicator ${
                    pendingSyncCount > 0 ? "pulse" : ""
                  }`}
                />
              )}
            </button>

            <button
              type="button"
              className="mobile-icon-btn"
              onClick={() => setShowGuideModal(true)}
              aria-label="Open MONO Quick Guide"
              title="Quick Guide"
            >
              <HelpCircle size={19} strokeWidth={1.85} />
            </button>

            <button
              type="button"
              className="mobile-avatar-btn"
              onClick={() => setActiveView("settings")}
              aria-label="Profile and Settings"
              title="Profile & Settings"
            >
              {photoURL ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photoURL} alt={user.displayName || "Profile"} />
              ) : (
                <span>{userInitial}</span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <section className="content">
        <header className="topline no-print">
          <div>
            <p className="date">
              {new Intl.DateTimeFormat("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
              }).format(new Date())}
            </p>
            <h1>{viewTitles[activeView].title}</h1>
            <p className="muted">{viewTitles[activeView].subtitle}</p>
          </div>

          <div className="topline-actions">
            <button
              type="button"
              className={`sync-pill-btn ${
                pendingSyncCount > 0 ? "needs-sync" : ""
              } ${googleStatus?.connected ? "is-connected" : ""}`}
              onClick={() => handleQuickCalendarSync()}
              disabled={syncingCalendar}
              title={
                googleStatus?.connected
                  ? googleStatus.lastSyncAt
                    ? `Last synced ${new Date(googleStatus.lastSyncAt).toLocaleString()}`
                    : "Connected — click to run first sync"
                  : "Connect Google Calendar in Settings"
              }
            >
              {googleStatus?.connected ? (
                <span
                  className={`sync-status-dot ${
                    pendingSyncCount > 0 ? "pulse" : ""
                  }`}
                />
              ) : (
                <CalendarDays size={14} />
              )}
              <RefreshCw
                size={13}
                className={syncingCalendar ? "spin" : ""}
              />
              <span>
                {syncingCalendar
                  ? "Syncing…"
                  : !googleStatus?.connected
                    ? "Connect Calendar"
                    : pendingSyncCount > 0
                      ? "Sync required"
                      : "Calendar synced"}
              </span>
              {googleStatus?.connected && pendingSyncCount > 0 && (
                <span className="sync-count-badge">{pendingSyncCount}</span>
              )}
            </button>

            <div className="search-box">
              <Search size={14} />
              <input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks… (/)"
                aria-label="Search tasks"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="search-clear"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>
        </header>

        {!user.emailVerified && (
          <div className="verify-banner no-print">
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <MailCheck size={16} />
              Please verify <strong>{user.email}</strong> to secure your account.
            </span>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleResendVerification}
              disabled={verificationSent}
            >
              {verificationSent ? "Verification sent" : "Resend link"}
            </button>
          </div>
        )}

        {dataError && (
          <div className="error-banner no-print" role="alert">
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{dataError}</span>
          </div>
        )}

        {/* VIEW: OVERVIEW */}
        {activeView === "overview" && (
          <div className="overview-grid">
            <div className="stack-col">
              <div className="panel">
                <div className="panel-header">
                  <h2>
                    <Sparkles size={15} style={{ color: "var(--accent)" }} />
                    Quick capture
                  </h2>
                </div>

                <form className="quick-add-form" onSubmit={handleQuickAdd}>
                  <div className="quick-add-main">
                    <input
                      ref={quickAddInputRef}
                      value={quickTitle}
                      onChange={(e) => setQuickTitle(e.target.value)}
                      placeholder="What needs to move forward?"
                      maxLength={280}
                      required
                    />
                    <button
                      type="submit"
                      className="btn-primary-sm"
                      disabled={!quickTitle.trim() || !quickSpaceId || submitting}
                    >
                      <Plus size={15} />
                      Add
                    </button>
                  </div>

                  <div className="quick-add-meta">
                    <select
                      className="select-pill"
                      value={quickSpaceId}
                      onChange={(e) => setQuickSpaceId(e.target.value)}
                      aria-label="Space"
                    >
                      {spaces.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>

                    <select
                      className="select-pill"
                      value={quickPriority}
                      onChange={(e) =>
                        setQuickPriority(e.target.value as TaskPriority)
                      }
                      aria-label="Priority"
                    >
                      {TASK_PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {PRIORITY_LABELS[p]} priority
                        </option>
                      ))}
                    </select>

                    <label className="date-field-pill">
                      <span>Schedule</span>
                      <input
                        type="date"
                        value={quickDueDate}
                        onChange={(e) => setQuickDueDate(e.target.value)}
                        aria-label="Scheduled date"
                      />
                    </label>

                    <label className="date-field-pill">
                      <span>Deadline</span>
                      <input
                        type="date"
                        value={quickDeadline}
                        onChange={(e) => setQuickDeadline(e.target.value)}
                        aria-label="Hard deadline"
                      />
                    </label>
                  </div>
                </form>
              </div>

              <div className="panel">
                <div className="panel-header">
                  <h2>
                    Tasks
                    <span className="count-chip">{overviewTasks.length}</span>
                  </h2>

                  <div className="segmented">
                    {(
                      [
                        ["open", "Open"],
                        ["in_progress", "Active"],
                        ["completed", "Done"],
                        ["all", "All"],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        className={overviewFilter === key ? "active" : ""}
                        onClick={() => setOverviewFilter(key)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {overviewTasks.length ? (
                  <div className="task-list overview-task-scroll">
                    {overviewTasks.map((t) => (
                      <TaskRow
                        key={t.id}
                        task={t}
                        space={spaces.find((s) => s.id === t.spaceId)}
                        onToggle={handleToggleTask}
                        onEdit={setEditingTask}
                        onDelete={handleDeleteTask}
                        onToggleStar={handleToggleStar}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    <strong>
                      {searchQuery
                        ? "No matching tasks"
                        : overviewFilter === "completed"
                          ? "No completed tasks yet"
                          : "You’re all caught up"}
                    </strong>
                    <span>
                      {searchQuery
                        ? "Try a different search keyword."
                        : "Capture something above to get momentum."}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="stack-col">
              <div className="panel">
                <div className="panel-header">
                  <h2>Today at a glance</h2>
                </div>

                <div className="stats-grid">
                  <div className="stat accent">
                    <strong>{stats.openCount}</strong>
                    <span>Open tasks</span>
                  </div>
                  <div className="stat">
                    <strong>{stats.completedCount}</strong>
                    <span>Completed</span>
                  </div>
                  <div className="stat">
                    <strong>{stats.dueTodayCount}</strong>
                    <span>Scheduled today</span>
                  </div>
                  <div className="stat">
                    <strong
                      style={{
                        color: stats.overdueCount > 0 ? "var(--danger)" : undefined,
                      }}
                    >
                      {stats.overdueCount}
                    </strong>
                    <span>Overdue</span>
                  </div>
                </div>

                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${stats.completionPct}%` }}
                  />
                </div>
                <div className="progress-caption">
                  <span>Completion rate</span>
                  <span>{stats.completionPct}%</span>
                </div>
              </div>

              <div className="panel">
                <div className="panel-header">
                  <h2>
                    High priority focus
                    <span className="count-chip">{highPriorityFocus.length}</span>
                  </h2>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "5px 10px", fontSize: 12 }}
                    onClick={() => {
                      setTasksTab("priority");
                      setActiveView("tasks");
                    }}
                  >
                    View all
                  </button>
                </div>

                {highPriorityFocus.length ? (
                  <div className="task-list">
                    {highPriorityFocus.slice(0, 4).map((t) => (
                      <TaskRow
                        key={t.id}
                        task={t}
                        space={spaces.find((s) => s.id === t.spaceId)}
                        onToggle={handleToggleTask}
                        onEdit={setEditingTask}
                        onDelete={handleDeleteTask}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    <strong>No urgent items</strong>
                    <span>Critical and High priority tasks appear here.</span>
                  </div>
                )}
              </div>

              <div className="panel">
                <div className="panel-header">
                  <h2>Spaces</h2>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "5px 10px", fontSize: 12 }}
                    onClick={() => setActiveView("spaces")}
                  >
                    Manage
                  </button>
                </div>

                <div className="task-list">
                  {spaces.map((space) => {
                    const count = activeTasks.filter(
                      (t) => t.spaceId === space.id && t.status !== "completed"
                    ).length;
                    return (
                      <button
                        key={space.id}
                        type="button"
                        className="task-row"
                        style={{ width: "100%", textAlign: "left" }}
                        onClick={() => {
                          setSelectedSpaceId(space.id);
                          setActiveView("spaces");
                        }}
                      >
                        <span
                          className="space-dot"
                          style={{ background: "var(--accent)" }}
                        />
                        <span className="task-title" style={{ flex: 1 }}>
                          {space.name}
                        </span>
                        <span className="count-chip">{count} open</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW: NOTES & WRITING STUDIO (+ TASK INBOX) */}
        {activeView === "inbox" && (
          <NotesInboxView
            user={user}
            photoURL={photoURL}
            penName={preferences.penName}
            accentColor={preferences.accentColor || "#d7ff5f"}
            spaces={spaces}
            inboxTasks={inboxTasks}
            quickTitle={quickTitle}
            quickSpaceId={quickSpaceId}
            submitting={submitting}
            onQuickTitleChange={setQuickTitle}
            onQuickAdd={handleQuickAdd}
            onScheduleTask={handleScheduleTask}
            onToggleTask={handleToggleTask}
            onEditTask={setEditingTask}
            onDeleteTask={handleDeleteTask}
            onConvertNoteToTask={async (title, notesBody) => {
              const targetSpace = quickSpaceId || spaces[0]?.id;
              if (!targetSpace) return;
              try {
                await createTask({
                  title: title.slice(0, 280),
                  notes: notesBody.slice(0, 2000),
                  spaceId: targetSpace,
                  priority: preferences.defaultPriority || "medium",
                  dueDate: today,
                });
                showToast("success", `Added "${title.slice(0, 40)}" to today's tasks.`);
              } catch (err) {
                showToast("error", formatFirebaseError(err));
              }
            }}
            onToast={showToast}
            refreshKey={notesRefreshKey}
          />
        )}

        {/* VIEW: CALENDAR */}
        {activeView === "calendar" && (
          <CalendarView
            tasks={filteredTasks}
            spaces={spaces}
            defaultSpaceId={quickSpaceId}
            googleAccounts={googleStatus?.accounts || []}
            onAddTask={async ({
              title,
              spaceId,
              priority,
              dueDate,
              scheduledTime,
            }) => {
              try {
                await createTask({
                  title,
                  spaceId,
                  priority,
                  dueDate,
                  scheduledTime: scheduledTime ?? null,
                });
                const accounts = googleStatus?.accounts || [];
                const targetAcc =
                  accounts.find(
                    (a) =>
                      a.spaceIds?.includes(spaceId) || a.spaceId === spaceId
                  ) ||
                  accounts.find(
                    (a) => (!a.spaceIds || a.spaceIds.length === 0) && !a.spaceId
                  ) ||
                  accounts.find((a) => a.isMain) ||
                  accounts[0];
                if (googleStatus?.connected && targetAcc) {
                  showToast(
                    "success",
                    `Task scheduled — syncing to ${
                      targetAcc.email || "Google Calendar"
                    }…`
                  );
                  void handleQuickCalendarSync(
                    targetAcc.accountId,
                    targetAcc.email || "Google Calendar"
                  );
                } else {
                  showToast("success", "Task scheduled.");
                }
              } catch (err) {
                showToast("error", formatFirebaseError(err));
              }
            }}
            onScheduleTask={handleScheduleTask}
            onToggleTask={handleToggleTask}
            onEditTask={setEditingTask}
            onDeleteTask={handleDeleteTask}
          />
        )}

        {/* VIEW: UNIFIED TASKS (Upcoming, By Priority, Overdue, Ongoing, Completed, All) */}
        {activeView === "tasks" && (
          <TasksView
            tasks={filteredTasks}
            spaces={spaces}
            defaultSpaceId={quickSpaceId}
            defaultPriority={preferences.defaultPriority}
            initialTab={tasksTab}
            onAddTask={async ({
              title,
              notes,
              spaceId,
              priority,
              dueDate,
              scheduledTime,
              deadline,
            }) => {
              try {
                await createTask({
                  title,
                  notes,
                  spaceId,
                  priority,
                  dueDate,
                  scheduledTime: scheduledTime ?? null,
                  deadline: deadline ?? null,
                });
                showToast("success", "Task added.");
              } catch (err) {
                showToast("error", formatFirebaseError(err));
              }
            }}
            onToggleTask={handleToggleTask}
            onChangeStatus={handleChangeTaskStatus}
            onEditTask={setEditingTask}
            onDeleteTask={handleDeleteTask}
            onToggleStar={handleToggleStar}
            onScheduleTask={handleScheduleTask}
          />
        )}

        {/* VIEW: FINANCE */}
        {activeView === "finance" && (
          <FinanceView
            entries={financeEntries}
            loading={financeLoading}
            currency={preferences.financeCurrency || "LKR"}
            customCategories={preferences.financeCategories || []}
            budgets={preferences.financeBudgets || {}}
            plan={preferences.financePlan}
            forecasts={preferences.financeForecasts || []}
            events={preferences.financeEvents || []}
            onCreateEntry={handleCreateFinanceEntry}
            onUpdateEntry={handleUpdateFinanceEntry}
            onDeleteEntry={handleDeleteFinanceEntry}
            onUpdateCurrency={(currency) =>
              updatePreferences({ financeCurrency: currency })
            }
            onUpdateCategories={(financeCategories) =>
              updatePreferences({ financeCategories })
            }
            onUpdateBudgets={(financeBudgets) =>
              updatePreferences({ financeBudgets })
            }
            onUpdatePlan={(financePlan) =>
              updatePreferences({ financePlan })
            }
            onUpdateForecasts={(financeForecasts) =>
              updatePreferences({ financeForecasts })
            }
            onUpdateEvents={(financeEvents) =>
              updatePreferences({ financeEvents })
            }
          />
        )}

        {/* VIEW: SPACES */}
        {activeView === "spaces" && (
          <SpacesView
            spaces={spaces}
            tasks={filteredTasks}
            lifeGoals={preferences.lifeGoals || []}
            selectedSpaceId={selectedSpaceId}
            googleAccounts={googleStatus?.accounts || []}
            syncingCalendar={syncingCalendar}
            onSelectSpace={setSelectedSpaceId}
            onCreateSpace={handleCreateSpace}
            onRenameSpace={handleRenameSpace}
            onDeleteSpace={handleDeleteSpace}
            onUpdateLifeGoals={(nextGoals) =>
              updatePreferences({ lifeGoals: nextGoals })
            }
            onAddTaskFromGoal={async (title, spaceId) => {
              try {
                await createTask({
                  title,
                  spaceId,
                  priority: preferences.defaultPriority,
                  dueDate: todayKey(),
                });
                showToast("success", `Added "${title}" to Tasks.`);
              } catch (err) {
                showToast("error", formatFirebaseError(err));
              }
            }}
            onAssignGoogleForSpace={async (spaceId, targetAccountId) => {
              if (!user) return;
              try {
                const token = await user.getIdToken();
                const accounts = googleStatus?.accounts || [];
                if (targetAccountId) {
                  const target = accounts.find(
                    (a) => a.accountId === targetAccountId
                  );
                  const currentIds =
                    target?.spaceIds && target.spaceIds.length > 0
                      ? target.spaceIds
                      : target?.spaceId
                        ? [target.spaceId]
                        : [];
                  const nextIds = Array.from(new Set([...currentIds, spaceId]));
                  const res = await fetch("/api/integrations/google/calendars", {
                    method: "PATCH",
                    headers: {
                      Authorization: `Bearer ${token}`,
                      "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                      accountId: targetAccountId,
                      spaceIds: nextIds,
                    }),
                  });
                  if (!res.ok) throw new Error("Could not link Google Calendar.");
                  await refreshGoogleStatus(user);
                  showToast(
                    "success",
                    `Linked space to ${target?.email || "Google Calendar"}.`
                  );
                } else {
                  const owner = accounts.find(
                    (a) =>
                      a.spaceIds?.includes(spaceId) || a.spaceId === spaceId
                  );
                  if (!owner) return;
                  const currentIds =
                    owner.spaceIds && owner.spaceIds.length > 0
                      ? owner.spaceIds
                      : owner.spaceId
                        ? [owner.spaceId]
                        : [];
                  const nextIds = currentIds.filter((id) => id !== spaceId);
                  const res = await fetch("/api/integrations/google/calendars", {
                    method: "PATCH",
                    headers: {
                      Authorization: `Bearer ${token}`,
                      "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                      accountId: owner.accountId,
                      spaceIds: nextIds,
                    }),
                  });
                  if (!res.ok) throw new Error("Could not unlink Google Calendar.");
                  await refreshGoogleStatus(user);
                  showToast("success", "Unlinked Google Calendar from space.");
                }
              } catch (err) {
                showToast(
                  "error",
                  err instanceof Error ? err.message : "Update failed."
                );
              }
            }}
            onConnectGoogleForSpace={handleConnectGoogleForSpace}
            onSyncGoogleAccount={handleQuickCalendarSync}
            onToggleTask={handleToggleTask}
            onEditTask={setEditingTask}
            onDeleteTask={handleDeleteTask}
          />
        )}

        {/* VIEW: INSIGHTS */}
        {activeView === "insights" && (
          <InsightsView tasks={tasks} spaces={spaces} />
        )}

        {/* VIEW: ARCHIVE & REPORTS */}
        {activeView === "reports" && (
          <ReportsView
            uid={user.uid}
            userName={user.displayName || user.email || "MONO User"}
            userEmail={user.email}
            tasks={tasks}
            spaces={spaces}
            preferences={preferences}
            onSaveReflection={async (monthKey, reflection, nextGoals) => {
              await updatePreferences({
                monthlyReflections: {
                  ...(preferences.monthlyReflections || {}),
                  [monthKey]: { reflection, nextGoals },
                },
              });
            }}
            onRestoreBackup={handleRestoreBackup}
            onArchiveOldCompleted={handleArchiveOldCompleted}
          />
        )}

        {/* VIEW: SETTINGS */}
        {activeView === "settings" && (
          <SettingsView
            user={user}
            photoURL={photoURL}
            spaces={spaces}
            preferences={preferences}
            onPhotoChange={setPhotoURL}
            onUpdateProfile={async (name) => {
              await updateProfile(user, { displayName: name });
              await setDoc(
                doc(db, "users", user.uid),
                { displayName: name, updatedAt: serverTimestamp() },
                { merge: true }
              );
              showToast("success", "Profile updated.");
            }}
            onUpdatePreferences={updatePreferences}
            onPasswordReset={async () => {
              if (!user.email) return;
              await sendPasswordResetEmail(auth, user.email);
              showToast("success", `Password reset link sent to ${user.email}.`);
            }}
            onAfterCalendarSync={(msg) => {
              setPendingDeleteSync(0);
              showToast("success", msg);
            }}
            onGoogleStatusUpdate={setGoogleStatus}
            onOpenGuide={() => setShowGuideModal(true)}
            onReplayOnboarding={() => setForceOnboarding(true)}
          />
        )}
      </section>

      {/* Mobile Sleek 5-Icon Bottom Navigation Dock */}
      <nav className="mobile-bottom-nav no-print" aria-label="Primary mobile navigation">
        <button
          type="button"
          className={`mobile-bottom-btn ${activeView === "overview" ? "active" : ""}`}
          onClick={() => {
            setMobileMoreOpen(false);
            setActiveView("overview");
          }}
          aria-label="Overview"
          title="Overview"
        >
          <span className="mobile-bottom-icon">
            <Home size={21} strokeWidth={activeView === "overview" ? 2.3 : 1.8} />
          </span>
        </button>

        <button
          type="button"
          className={`mobile-bottom-btn ${activeView === "tasks" ? "active" : ""}`}
          onClick={() => {
            setMobileMoreOpen(false);
            setActiveView("tasks");
          }}
          aria-label="Tasks"
          title="Tasks"
        >
          <span className="mobile-bottom-icon">
            <ListTodo size={21} strokeWidth={activeView === "tasks" ? 2.3 : 1.8} />
          </span>
        </button>

        <button
          type="button"
          className="mobile-dock-add-btn"
          onClick={() => {
            setMobileMoreOpen(false);
            setMobileAddTime("");
            setMobileAddOpen(true);
          }}
          aria-label="Quick add task"
          title="Quick add task"
        >
          <Plus size={24} strokeWidth={2.6} />
        </button>

        <button
          type="button"
          className={`mobile-bottom-btn ${activeView === "calendar" ? "active" : ""}`}
          onClick={() => {
            setMobileMoreOpen(false);
            setActiveView("calendar");
          }}
          aria-label="Calendar"
          title="Calendar"
        >
          <span className="mobile-bottom-icon">
            <CalendarDays size={21} strokeWidth={activeView === "calendar" ? 2.3 : 1.8} />
          </span>
        </button>

        <button
          type="button"
          className="mobile-bottom-btn"
          onClick={() => {
            setMobileMoreOpen(false);
            if (preferences.aiCompanionEnabled === false) {
              setActiveView("inbox");
            } else {
              setMinoOpenSignal((n) => n + 1);
            }
          }}
          aria-label="Talk to Mino"
          title="Talk to Mino"
        >
          <span className="mobile-bottom-icon">
            <MinoFaceIcon size={23} />
          </span>
        </button>
      </nav>

      {/* Mobile Center "+" Quick Add Bottom Sheet */}
      {mobileAddOpen && (
        <div
          className="modal-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Quick add task"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileAddOpen(false);
          }}
        >
          <div className="modal-card" style={{ maxWidth: 440 }}>
            <div className="panel-header" style={{ marginBottom: 12 }}>
              <h2>
                <Plus size={16} style={{ color: "var(--accent)" }} />
                Quick Add Task
              </h2>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: "5px 10px", fontSize: 11.5 }}
                  onClick={() => {
                    setMobileAddOpen(false);
                    setActiveView("inbox");
                  }}
                >
                  <Feather size={12} />
                  Write in Diary
                </button>
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => setMobileAddOpen(false)}
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <form
              style={{ display: "grid", gap: 12 }}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!quickTitle.trim() || !quickSpaceId) return;
                setSubmitting(true);
                try {
                  await createTask({
                    title: quickTitle.trim(),
                    spaceId: quickSpaceId,
                    priority: quickPriority,
                    dueDate: quickDueDate || todayKey(),
                    scheduledTime: mobileAddTime || null,
                    deadline: quickDeadline || null,
                  });
                  setQuickTitle("");
                  setMobileAddTime("");
                  setMobileAddOpen(false);
                  showToast("success", "Task added.");
                } catch (err) {
                  showToast("error", formatFirebaseError(err));
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="mobile-quick-title">Task</label>
                <input
                  id="mobile-quick-title"
                  autoFocus
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  placeholder="What needs to move forward?"
                  maxLength={280}
                  required
                />
              </div>

              <div className="drawer-grid-2">
                <div className="field" style={{ margin: 0 }}>
                  <label htmlFor="mobile-quick-space">Space</label>
                  <select
                    id="mobile-quick-space"
                    value={quickSpaceId}
                    onChange={(e) => setQuickSpaceId(e.target.value)}
                  >
                    {spaces.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field" style={{ margin: 0 }}>
                  <label htmlFor="mobile-quick-priority">Priority</label>
                  <select
                    id="mobile-quick-priority"
                    value={quickPriority}
                    onChange={(e) =>
                      setQuickPriority(e.target.value as TaskPriority)
                    }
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
                  <label htmlFor="mobile-quick-date">Date</label>
                  <input
                    id="mobile-quick-date"
                    type="date"
                    value={quickDueDate || todayKey()}
                    onChange={(e) => setQuickDueDate(e.target.value)}
                  />
                </div>
                <div className="field" style={{ margin: 0 }}>
                  <label htmlFor="mobile-quick-time">Time (optional)</label>
                  <input
                    id="mobile-quick-time"
                    type="time"
                    value={mobileAddTime}
                    onChange={(e) => setMobileAddTime(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setMobileAddOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary-sm"
                  disabled={!quickTitle.trim() || !quickSpaceId || submitting}
                >
                  <Plus size={14} />
                  {submitting ? "Adding…" : "Add task"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mobile Slide-Out Left Sidebar Drawer */}
      {mobileMoreOpen && (
        <div
          className="mobile-drawer-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-label="MONO Sidebar"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMoreOpen(false);
          }}
        >
          <aside className="mobile-sidebar-drawer">
            <div className="sidebar-header">
              <div className="brand-row">
                <MonoLogo size={32} />
                <span className="brand" style={{ fontSize: 20 }}>
                  MONO
                </span>
              </div>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setMobileMoreOpen(false)}
                aria-label="Close sidebar"
              >
                <X size={18} />
              </button>
            </div>

            <div className="sidebar-scroll">
              <nav className="sidebar-nav" aria-label="Sidebar navigation">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const badge = navCounts[item.id];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`nav-item ${activeView === item.id ? "active" : ""}`}
                      onClick={() => {
                        setActiveView(item.id);
                        setMobileMoreOpen(false);
                      }}
                    >
                      <span className="nav-item-left">
                        <Icon size={17} className="nav-icon" />
                        <span className="nav-item-label">{item.label}</span>
                      </span>
                      {typeof badge === "number" && badge > 0 && (
                        <span className="nav-badge">{badge}</span>
                      )}
                    </button>
                  );
                })}
              </nav>

              <div className="sidebar-section-label">
                <span>Spaces</span>
                <button
                  type="button"
                  className="btn-icon"
                  style={{ padding: 3 }}
                  onClick={() => {
                    setActiveView("spaces");
                    setMobileMoreOpen(false);
                  }}
                  aria-label="Manage spaces"
                >
                  <Plus size={13} />
                </button>
              </div>

              <div className="sidebar-spaces">
                {spaces.map((space) => {
                  const count = activeTasks.filter(
                    (t) => t.spaceId === space.id && t.status !== "completed"
                  ).length;
                  const isSelected =
                    activeView === "spaces" && selectedSpaceId === space.id;
                  return (
                    <button
                      key={space.id}
                      type="button"
                      className={`nav-item ${isSelected ? "active" : ""}`}
                      onClick={() => {
                        setSelectedSpaceId(space.id);
                        setActiveView("spaces");
                        setMobileMoreOpen(false);
                      }}
                    >
                      <span className="nav-item-left">
                        <span
                          className="space-dot"
                          style={{
                            background: isSelected
                              ? "var(--accent)"
                              : "var(--muted)",
                          }}
                        />
                        <span className="nav-item-label">{space.name}</span>
                      </span>
                      <span className="nav-badge">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sidebar-footer">
              <div className="user-pill">
                <div className="user-avatar">
                  {photoURL ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={photoURL} alt={user.displayName || "Profile"} />
                  ) : (
                    userInitial
                  )}
                </div>
                <div className="user-meta">
                  <div className="user-name">{user.displayName || "MONO User"}</div>
                  <div className="user-email">
                    {preferences.tagline?.trim() || user.email}
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="nav-item"
                  style={{ flex: 1 }}
                  onClick={() => {
                    setMobileMoreOpen(false);
                    setShowGuideModal(true);
                  }}
                >
                  <span className="nav-item-left">
                    <HelpCircle size={15} />
                    <span>Guide</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="nav-item"
                  style={{ flex: 1 }}
                  onClick={() => {
                    setMobileMoreOpen(false);
                    handleSignOut();
                  }}
                >
                  <span className="nav-item-left">
                    <LogOut size={15} />
                    <span>Sign out</span>
                  </span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Incomplete / Overdue Task Check-In Popup */}
      {showOverduePopup && overdueTasks.length > 0 && (
        <div className="modal-backdrop no-print" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 10,
              }}
            >
              <h2 style={{ margin: 0, fontSize: 18, display: "flex", alignItems: "center", gap: 8 }}>
                <AlertTriangle size={18} style={{ color: "var(--warn)" }} />
                {overdueTasks.length} task{overdueTasks.length > 1 ? "s" : ""} past schedule
              </h2>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setShowOverduePopup(false)}
                aria-label="Dismiss"
              >
                <X size={16} />
              </button>
            </div>

            <p className="muted" style={{ marginBottom: 14, fontSize: 13 }}>
              Complete, snooze, or reschedule these items to keep your day clear.
            </p>

            <div className="task-list" style={{ maxHeight: 260, overflowY: "auto", marginBottom: 16 }}>
              {overdueTasks.slice(0, 5).map((t) => (
                <div className="task-row" key={t.id}>
                  <div className="task-main" onClick={() => {
                    setShowOverduePopup(false);
                    setEditingTask(t);
                  }}>
                    <span className="task-title">{t.title}</span>
                    <span className="task-subline">
                      {t.dueDate ? `Scheduled ${t.dueDate}` : ""}
                      {t.deadline ? ` · Deadline ${t.deadline}` : ""}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "4px 9px", fontSize: 11.5 }}
                    onClick={() => handleScheduleTask(t.id, today)}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    className="btn-primary-sm"
                    style={{ padding: "4px 9px", fontSize: 11.5 }}
                    onClick={() => handleToggleTask(t)}
                  >
                    Done
                  </button>
                </div>
              ))}
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <button
                type="button"
                className="btn-secondary"
                onClick={async () => {
                  await updatePreferences({ incompletePopupEnabled: false });
                  setShowOverduePopup(false);
                }}
              >
                Don’t show again
              </button>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setShowOverduePopup(false);
                    setTasksTab("overdue");
                    setActiveView("tasks");
                  }}
                >
                  Open Overdue
                </button>
                <button
                  type="button"
                  className="btn-primary-sm"
                  onClick={() => setShowOverduePopup(false)}
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* First-Time Welcome Onboarding (or replayed from Settings) */}
      {(forceOnboarding ||
        (userDocLoaded &&
          tasksLoaded &&
          preferences.onboardingCompleted !== true &&
          tasks.length === 0)) && (
          <OnboardingModal
            displayName={user.displayName || ""}
            preferences={preferences}
            googleConfigured={Boolean(googleStatus?.configured)}
            onUpdateProfile={async (name) => {
              await updateProfile(user, { displayName: name });
              await setDoc(
                doc(db, "users", user.uid),
                { displayName: name, updatedAt: serverTimestamp() },
                { merge: true }
              );
            }}
            onUpdatePreferences={updatePreferences}
            onConnectGoogle={async () => {
              try {
                const token = await user.getIdToken();
                const res = await fetch("/api/integrations/google/connect", {
                  method: "POST",
                  headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                  },
                  body: JSON.stringify({}),
                });
                const data = (await res.json()) as {
                  url?: string;
                  error?: string;
                };
                if (!res.ok || !data.url) {
                  throw new Error(data.error || "Could not start Google OAuth.");
                }
                window.location.assign(data.url);
              } catch (err) {
                showToast(
                  "error",
                  err instanceof Error
                    ? err.message
                    : "Could not connect Google Calendar."
                );
              }
            }}
            onComplete={async () => {
              setForceOnboarding(false);
              await updatePreferences({ onboardingCompleted: true });
            }}
          />
        )}

      {/* MONO Quick Guide Modal */}
      {showGuideModal && (
        <GuideModal
          onClose={() => setShowGuideModal(false)}
          onReplayOnboarding={() => setForceOnboarding(true)}
        />
      )}

      {/* One-time "He made it for you." Finance & Forecast update announcement */}
      {userDocLoaded &&
        preferences.onboardingCompleted !== false &&
        !forceOnboarding &&
        !announcementDismissed &&
        !preferences.seenAnnouncements?.financeForecastV1 && (
          <UpdateAnnouncementModal
            onDismiss={() => {
              setAnnouncementDismissed(true);
              try {
                localStorage.setItem("mono_seen_announcement_finance_v1", "1");
              } catch {
                // ignore
              }
              void updatePreferences({
                seenAnnouncements: {
                  ...(preferences.seenAnnouncements || {}),
                  financeForecastV1: true,
                },
              });
            }}
            onExploreFinance={() => {
              setAnnouncementDismissed(true);
              try {
                localStorage.setItem("mono_seen_announcement_finance_v1", "1");
              } catch {
                // ignore
              }
              void updatePreferences({
                seenAnnouncements: {
                  ...(preferences.seenAnnouncements || {}),
                  financeForecastV1: true,
                },
              });
              setActiveView("finance");
            }}
          />
        )}

      {/* AI Voice Companion */}
      {preferences.aiCompanionEnabled !== false && (
        <VoiceCompanion
          user={user}
          preferences={preferences}
          tasks={tasks}
          spaces={spaces}
          financeEntries={financeEntries}
          defaultSpaceId={quickSpaceId}
          autoOpen={autoOpenMino}
          openSignal={minoOpenSignal}
          onAddTask={async ({
            title,
            spaceId,
            priority,
            dueDate,
            scheduledTime,
          }) => {
            try {
              await createTask({
                title,
                spaceId,
                priority,
                dueDate,
                scheduledTime: scheduledTime ?? null,
              });
              showToast("success", `Added "${title}".`);
            } catch (err) {
              showToast("error", formatFirebaseError(err));
            }
          }}
          onAddFinance={handleCreateFinanceEntry}
          onAddNote={async ({ title, content, vibe }) => {
            if (!user) return;
            try {
              const token = await user.getIdToken();
              const res = await fetch("/api/notes", {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${token}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  title,
                  content,
                  vibe,
                  font: vibe === "poem" || vibe === "journal" ? "serif" : "sans",
                  pinned: false,
                }),
              });
              if (!res.ok) throw new Error("Could not save to Diary.");
              setNotesRefreshKey((n) => n + 1);
              showToast("success", `Saved "${title}" to Diary & Notes.`);
            } catch (err) {
              showToast(
                "error",
                err instanceof Error ? err.message : "Could not save to Diary."
              );
            }
          }}
          onUpdatePreferences={updatePreferences}
        />
      )}

      <TaskDrawer
        task={editingTask}
        spaces={spaces}
        onClose={() => setEditingTask(null)}
        onSave={handleSaveTask}
        onDelete={handleDeleteTask}
        onDuplicate={handleDuplicateTask}
      />

      {toast && (
        <div className={`toast ${toast.type} no-print`} role="status">
          {toast.type === "success" ? (
            <CheckCircle2 size={16} />
          ) : (
            <AlertCircle size={16} />
          )}
          <span>{toast.text}</span>
          <button
            type="button"
            className="btn-icon"
            style={{ padding: 2, marginLeft: 4 }}
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </main>
  );
}

"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Compass,
  Download,
  List,
  Pencil,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  Tag,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { addDaysKey, todayKey } from "@/lib/date-utils";
import {
  DEFAULT_FINANCE_CATEGORIES,
  FINANCE_STATUS_LABELS,
  FinanceEntry,
  FinanceEventBudget,
  FinanceForecastItem,
  FinancePlan,
  FinanceStatus,
  FinanceType,
} from "@/types/mono";
import { FinancePlannerTab } from "./finance-planner-tab";

interface FinanceViewProps {
  entries: FinanceEntry[];
  loading: boolean;
  currency: string;
  customCategories: string[];
  budgets: Record<string, number>;
  plan?: FinancePlan;
  forecasts: FinanceForecastItem[];
  events: FinanceEventBudget[];
  onCreateEntry: (payload: Omit<FinanceEntry, "id" | "createdAt" | "updatedAt">) => Promise<void>;
  onUpdateEntry: (id: string, patch: Partial<FinanceEntry>) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
  onUpdateCurrency: (currency: string) => Promise<void>;
  onUpdateCategories: (categories: string[]) => Promise<void>;
  onUpdateBudgets: (budgets: Record<string, number>) => Promise<void>;
  onUpdatePlan: (plan: FinancePlan) => Promise<void>;
  onUpdateForecasts: (items: FinanceForecastItem[]) => Promise<void>;
  onUpdateEvents: (events: FinanceEventBudget[]) => Promise<void>;
}

type FinanceTab = "ledger" | "board" | "calendar" | "planner" | "reports";
type ReportPeriod = "weekly" | "monthly" | "yearly";

const CURRENCIES = ["LKR", "USD", "EUR", "GBP", "INR", "AUD", "CAD"] as const;

export function getEffectiveFinanceStatus(
  entry: FinanceEntry,
  today: string
): FinanceStatus {
  if (
    (entry.status === "to_be_paid" || entry.status === "to_be_received") &&
    entry.date < today
  ) {
    return "overdue";
  }
  return entry.status;
}

export function formatMoney(amount: number, currency: string): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${currency} ${safe.toLocaleString("en-US", {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function FinanceView({
  entries,
  loading,
  currency,
  customCategories,
  budgets,
  plan,
  forecasts,
  events,
  onCreateEntry,
  onUpdateEntry,
  onDeleteEntry,
  onUpdateCurrency,
  onUpdateCategories,
  onUpdateBudgets,
  onUpdatePlan,
  onUpdateForecasts,
  onUpdateEvents,
}: FinanceViewProps) {
  const today = todayKey();
  const [tab, setTab] = useState<FinanceTab>("ledger");

  // Filters (Ledger & Board)
  const [queryText, setQueryText] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | FinanceType>("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | FinanceStatus>("all");

  // Custom categories & monthly budgets managers
  const [showCatManager, setShowCatManager] = useState(false);
  const [newCatInput, setNewCatInput] = useState("");
  const [showBudgetManager, setShowBudgetManager] = useState(false);
  const [budgetCategory, setBudgetCategory] = useState("Food");
  const [budgetAmount, setBudgetAmount] = useState("");

  // Add/Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState("");
  const [formType, setFormType] = useState<FinanceType>("expense");
  const [formAmount, setFormAmount] = useState("");
  const [formCategory, setFormCategory] = useState("Food");
  const [formDate, setFormDate] = useState(today);
  const [formStatus, setFormStatus] = useState<FinanceStatus>("paid");
  const [formRecurring, setFormRecurring] = useState<
    "none" | "daily" | "weekly" | "monthly" | "yearly"
  >("none");
  const [formEndDate, setFormEndDate] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Kanban drag state
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropCol, setDropCol] = useState<FinanceStatus | null>(null);

  // Calendar state
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedCalDate, setSelectedCalDate] = useState(today);

  // Reports state
  const [reportPeriod, setReportPeriod] = useState<ReportPeriod>("monthly");
  const [reportMonth, setReportMonth] = useState(() => today.slice(0, 7)); // YYYY-MM
  const [reportYear, setReportYear] = useState(() => today.slice(0, 4)); // YYYY

  const allCategories = useMemo(() => {
    const set = new Set<string>([
      ...DEFAULT_FINANCE_CATEGORIES,
      ...customCategories,
      ...entries.map((e) => e.category).filter(Boolean),
    ]);
    return Array.from(set);
  }, [customCategories, entries]);

  // Current month KPI summary
  const monthPrefix = today.slice(0, 7);
  const kpi = useMemo(() => {
    let monthIncome = 0;
    let monthExpense = 0;
    let toBePaid = 0;
    let toBeReceived = 0;
    let overdueCount = 0;

    for (const e of entries) {
      const eff = getEffectiveFinanceStatus(e, today);
      if (eff === "cancelled") continue;
      if (eff === "overdue") overdueCount += 1;
      if (e.type === "expense" && (eff === "to_be_paid" || eff === "overdue")) {
        toBePaid += e.amount;
      }
      if (e.type === "income" && (eff === "to_be_received" || eff === "overdue")) {
        toBeReceived += e.amount;
      }
      if (e.date.startsWith(monthPrefix)) {
        if (e.type === "income") monthIncome += e.amount;
        else monthExpense += e.amount;
      }
    }

    return {
      monthIncome,
      monthExpense,
      net: monthIncome - monthExpense,
      toBePaid,
      toBeReceived,
      overdueCount,
    };
  }, [entries, monthPrefix, today]);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return entries.filter((e) => {
      const eff = getEffectiveFinanceStatus(e, today);
      if (typeFilter !== "all" && e.type !== typeFilter) return false;
      if (categoryFilter !== "all" && e.category !== categoryFilter) return false;
      if (statusFilter !== "all" && eff !== statusFilter) return false;
      if (q) {
        return (
          e.title.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          (e.notes || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [entries, queryText, typeFilter, categoryFilter, statusFilter, today]);

  const openNewModal = (presetDate?: string, presetType?: FinanceType) => {
    const t = presetType || "expense";
    setEditingId(null);
    setFormTitle("");
    setFormType(t);
    setFormAmount("");
    setFormCategory(t === "income" ? "Salary" : allCategories[0] || "Food");
    setFormDate(presetDate || today);
    setFormStatus(t === "income" ? "received" : "paid");
    setFormRecurring("none");
    setFormEndDate("");
    setFormNotes("");
    setModalOpen(true);
  };

  const openEditModal = (entry: FinanceEntry) => {
    setEditingId(entry.id);
    setFormTitle(entry.title);
    setFormType(entry.type);
    setFormAmount(String(entry.amount));
    setFormCategory(entry.category);
    setFormDate(entry.date);
    setFormStatus(entry.status);
    setFormRecurring(entry.recurring || "none");
    setFormEndDate("");
    setFormNotes(entry.notes || "");
    setModalOpen(true);
  };

  const recurringPreviewCount = useMemo(() => {
    if (editingId || formRecurring === "none" || !formEndDate || formEndDate <= formDate) {
      return 1;
    }
    const [sy, sm, sd] = formDate.split("-").map(Number);
    const [ey, em, ed] = formEndDate.split("-").map(Number);
    if (!sy || !sm || !sd || !ey || !em || !ed) return 1;
    const endDt = new Date(ey, em - 1, ed);
    let cursor = new Date(sy, sm - 1, sd);
    let count = 0;
    while (cursor <= endDt && count < 31) {
      count += 1;
      if (formRecurring === "daily") {
        cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1);
      } else if (formRecurring === "weekly") {
        cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 7);
      } else if (formRecurring === "monthly") {
        cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, sd);
      } else {
        cursor = new Date(cursor.getFullYear() + 1, cursor.getMonth(), sd);
      }
    }
    return Math.max(1, count);
  }, [editingId, formRecurring, formDate, formEndDate]);

  const handleSubmitEntry = async (e: FormEvent) => {
    e.preventDefault();
    const amount = Number(formAmount);
    if (!formTitle.trim() || !Number.isFinite(amount) || amount < 0) return;
    setSaving(true);
    try {
      const payload = {
        title: formTitle.trim(),
        type: formType,
        amount,
        category: formCategory.trim() || "Other",
        date: formDate || today,
        endDate:
          !editingId && formRecurring !== "none" && formEndDate > formDate
            ? formEndDate
            : null,
        status: formStatus,
        recurring: formRecurring,
        notes: formNotes.trim(),
      };
      if (editingId) {
        await onUpdateEntry(editingId, payload);
      } else {
        await onCreateEntry(payload);
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleAddCategory = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newCatInput.trim();
    if (!cleaned) return;
    if (allCategories.some((c) => c.toLowerCase() === cleaned.toLowerCase())) {
      setNewCatInput("");
      return;
    }
    await onUpdateCategories([...customCategories, cleaned]);
    setNewCatInput("");
  };

  const handleRemoveCustomCategory = async (cat: string) => {
    await onUpdateCategories(customCategories.filter((c) => c !== cat));
  };

  const handleSaveBudget = async (e: FormEvent) => {
    e.preventDefault();
    const limit = Number(budgetAmount);
    if (!budgetCategory || !Number.isFinite(limit) || limit <= 0) return;
    await onUpdateBudgets({ ...budgets, [budgetCategory]: limit });
    setBudgetAmount("");
  };

  const handleRemoveBudget = async (cat: string) => {
    const next = { ...budgets };
    delete next[cat];
    await onUpdateBudgets(next);
  };

  // Live monthly spend per category vs user-defined monthly budget caps
  const budgetStatuses = useMemo(() => {
    const spentMap = new Map<string, number>();
    for (const e of entries) {
      if (e.type !== "expense" || e.status === "cancelled") continue;
      if (!e.date.startsWith(monthPrefix)) continue;
      spentMap.set(e.category, (spentMap.get(e.category) || 0) + e.amount);
    }
    return Object.entries(budgets)
      .filter(([, limit]) => typeof limit === "number" && limit > 0)
      .map(([cat, limit]) => {
        const spent = spentMap.get(cat) || 0;
        const pct = Math.round((spent / limit) * 100);
        const level: "ok" | "warn" | "over" =
          pct >= 100 ? "over" : pct >= 80 ? "warn" : "ok";
        return { cat, limit, spent, pct, level };
      })
      .sort((a, b) => b.pct - a.pct);
  }, [entries, budgets, monthPrefix]);

  const handleQuickSettle = async (entry: FinanceEntry) => {
    const nextStatus: FinanceStatus =
      entry.type === "income" ? "received" : "paid";
    await onUpdateEntry(entry.id, { status: nextStatus });
  };

  // Calendar grid dates
  const calendarDays = useMemo(() => {
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const firstDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ dateKey: string | null; day: number | null }> = [];
    for (let i = 0; i < firstDow; i++) cells.push({ dateKey: null, day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(
        d
      ).padStart(2, "0")}`;
      cells.push({ dateKey: key, day: d });
    }
    return cells;
  }, [calMonth]);

  const entriesByDate = useMemo(() => {
    const map = new Map<
      string,
      {
        items: FinanceEntry[];
        forecasts: FinanceForecastItem[];
        events: FinanceEventBudget[];
        income: number;
        expense: number;
      }
    >();
    const getBucket = (dateKey: string) => {
      const existing = map.get(dateKey);
      if (existing) return existing;
      const fresh = {
        items: [] as FinanceEntry[],
        forecasts: [] as FinanceForecastItem[],
        events: [] as FinanceEventBudget[],
        income: 0,
        expense: 0,
      };
      map.set(dateKey, fresh);
      return fresh;
    };

    for (const e of entries) {
      if (e.status === "cancelled") continue;
      const bucket = getBucket(e.date);
      bucket.items.push(e);
      if (e.type === "income") bucket.income += e.amount;
      else bucket.expense += e.amount;
    }

    for (const fc of forecasts) {
      if (fc.convertedToLedger) continue;
      const key = /^\d{4}-\d{2}-\d{2}$/.test(fc.targetMonth)
        ? fc.targetMonth
        : /^\d{4}-\d{2}$/.test(fc.targetMonth)
          ? `${fc.targetMonth}-01`
          : null;
      if (!key) continue;
      getBucket(key).forecasts.push(fc);
    }

    for (const ev of events) {
      if (ev.date && /^\d{4}-\d{2}-\d{2}$/.test(ev.date)) {
        getBucket(ev.date).events.push(ev);
      }
    }

    return map;
  }, [entries, forecasts, events]);

  // Report aggregation (Weekly / Monthly / Yearly)
  const reportData = useMemo(() => {
    const weekStart = addDaysKey(today, -6);
    const matching = entries.filter((e) => {
      if (e.status === "cancelled") return false;
      if (reportPeriod === "weekly") {
        return e.date >= weekStart && e.date <= today;
      }
      if (reportPeriod === "monthly") {
        return e.date.startsWith(reportMonth);
      }
      return e.date.startsWith(reportYear);
    });

    let income = 0;
    let expense = 0;
    let pendingOut = 0;
    let pendingIn = 0;
    const expenseByCat = new Map<string, number>();
    const incomeByCat = new Map<string, number>();

    for (const e of matching) {
      const eff = getEffectiveFinanceStatus(e, today);
      if (e.type === "income") {
        income += e.amount;
        if (eff === "to_be_received" || eff === "overdue") pendingIn += e.amount;
        incomeByCat.set(e.category, (incomeByCat.get(e.category) || 0) + e.amount);
      } else {
        expense += e.amount;
        if (eff === "to_be_paid" || eff === "overdue") pendingOut += e.amount;
        expenseByCat.set(
          e.category,
          (expenseByCat.get(e.category) || 0) + e.amount
        );
      }
    }

    const net = income - expense;
    const savingsRate =
      income > 0 ? Math.round(((income - expense) / income) * 100) : 0;

    return {
      count: matching.length,
      entries: matching,
      income,
      expense,
      net,
      savingsRate,
      pendingOut,
      pendingIn,
      expenseCats: Array.from(expenseByCat.entries()).sort((a, b) => b[1] - a[1]),
      incomeCats: Array.from(incomeByCat.entries()).sort((a, b) => b[1] - a[1]),
    };
  }, [entries, reportPeriod, reportMonth, reportYear, today]);

  const handleExportCsv = () => {
    const csvCell = (val: string) => {
      const safe = /^[=+\-@]/.test(val) ? `'${val}` : val;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const header = ["Date", "Title", "Type", "Category", "Amount", "Currency", "Status", "Notes"];
    const rows = reportData.entries.map((e) => [
      e.date,
      csvCell(e.title),
      e.type,
      csvCell(e.category),
      String(e.amount),
      currency,
      FINANCE_STATUS_LABELS[getEffectiveFinanceStatus(e, today)],
      csvCell(e.notes || ""),
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mono-finance-${reportPeriod}-${
      reportPeriod === "monthly"
        ? reportMonth
        : reportPeriod === "yearly"
          ? reportYear
          : today
    }.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const boardCols: Array<{ id: FinanceStatus; label: string }> = [
    { id: "to_be_paid", label: "To be Paid" },
    { id: "to_be_received", label: "To be Received" },
    { id: "overdue", label: "Overdue" },
    { id: "paid", label: "Paid" },
    { id: "received", label: "Received" },
  ];

  return (
    <div style={{ display: "grid", gap: 16, marginTop: 18 }}>
      {/* Top KPI Summary Strip */}
      <div className="finance-kpi-grid">
        <div className="panel finance-kpi-card">
          <span className="muted" style={{ fontSize: 12 }}>
            This Month Income
          </span>
          <strong className="finance-kpi-val is-income">
            {formatMoney(kpi.monthIncome, currency)}
          </strong>
        </div>
        <div className="panel finance-kpi-card">
          <span className="muted" style={{ fontSize: 12 }}>
            This Month Expenses
          </span>
          <strong className="finance-kpi-val is-expense">
            {formatMoney(kpi.monthExpense, currency)}
          </strong>
        </div>
        <div className="panel finance-kpi-card">
          <span className="muted" style={{ fontSize: 12 }}>
            Net Balance
          </span>
          <strong
            className="finance-kpi-val"
            style={{
              color: kpi.net >= 0 ? "var(--accent-text)" : "var(--danger)",
            }}
          >
            {kpi.net >= 0 ? "+" : "-"}
            {formatMoney(Math.abs(kpi.net), currency)}
          </strong>
        </div>
        <div className="panel finance-kpi-card">
          <span className="muted" style={{ fontSize: 12 }}>
            Pending &amp; Overdue
          </span>
          <strong className="finance-kpi-val" style={{ fontSize: 15 }}>
            {kpi.overdueCount > 0 ? (
              <span style={{ color: "var(--danger)" }}>
                {kpi.overdueCount} overdue
              </span>
            ) : (
              <span>All on track</span>
            )}
          </strong>
          <span className="muted" style={{ fontSize: 11 }}>
            Pay: {formatMoney(kpi.toBePaid, currency)} · Rec:{" "}
            {formatMoney(kpi.toBeReceived, currency)}
          </span>
        </div>
      </div>

      {/* Main Toolbar: Sub-views + Currency + Categories + Add */}
      <div
        className="panel no-print"
        style={{
          padding: 12,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <div className="segmented" style={{ flexWrap: "wrap" }}>
          {(
            [
              { id: "ledger", label: "Ledger", icon: List },
              { id: "board", label: "Board", icon: Columns3 },
              { id: "calendar", label: "Calendar", icon: CalendarIcon },
              { id: "planner", label: "Plans & Forecast", icon: Compass },
              { id: "reports", label: "Reports", icon: BarChart3 },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                className={tab === t.id ? "active" : ""}
                onClick={() => setTab(t.id)}
                style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <Icon size={13} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <select
            className="select-pill"
            value={currency}
            onChange={(e) => onUpdateCurrency(e.target.value)}
            aria-label="Currency"
            title="Display currency"
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn-secondary"
            style={{ padding: "6px 10px", fontSize: 12 }}
            onClick={() => {
              setShowBudgetManager((s) => !s);
              setShowCatManager(false);
            }}
          >
            <ShieldAlert size={13} />
            Budgets
          </button>

          <button
            type="button"
            className="btn-secondary"
            style={{ padding: "6px 10px", fontSize: 12 }}
            onClick={() => {
              setShowCatManager((s) => !s);
              setShowBudgetManager(false);
            }}
          >
            <Tag size={13} />
            Categories
          </button>

          <button
            type="button"
            className="btn-primary-sm"
            onClick={() => openNewModal()}
          >
            <Plus size={14} />
            Add entry
          </button>
        </div>
      </div>

      {/* Collapsible Monthly Budget Limits Manager */}
      {showBudgetManager && (
        <div className="panel no-print" style={{ display: "grid", gap: 10 }}>
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <h2>
              <ShieldAlert size={15} style={{ color: "var(--accent)" }} />
              Monthly Budget Limits (Soft Cap per Category)
            </h2>
            <button
              type="button"
              className="btn-icon"
              onClick={() => setShowBudgetManager(false)}
              aria-label="Close budgets"
            >
              <X size={15} />
            </button>
          </div>
          <p className="muted" style={{ fontSize: 12, margin: 0 }}>
            Set a monthly spending cap per category — MONO shows a warning bar once
            you reach 80% and alerts you if you cross 100%.
          </p>
          <form
            onSubmit={handleSaveBudget}
            style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
          >
            <select
              className="select-pill"
              value={budgetCategory}
              onChange={(e) => setBudgetCategory(e.target.value)}
            >
              {allCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="1"
              step="any"
              className="input"
              style={{ flex: 1, minWidth: 150, padding: "8px 11px", fontSize: 13 }}
              value={budgetAmount}
              onChange={(e) => setBudgetAmount(e.target.value)}
              placeholder={`Monthly cap in ${currency} (e.g. 30000)`}
            />
            <button
              type="submit"
              className="btn-primary-sm"
              disabled={!budgetAmount || Number(budgetAmount) <= 0}
            >
              <Plus size={14} />
              Set limit
            </button>
          </form>
        </div>
      )}

      {/* Live Monthly Budget Progress Bars (visible whenever budgets are configured) */}
      {budgetStatuses.length > 0 && (
        <div className="panel" style={{ display: "grid", gap: 10, padding: 14 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <strong style={{ fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6 }}>
              <ShieldAlert size={14} style={{ color: "var(--accent)" }} />
              Monthly Budgets ({monthPrefix})
            </strong>
            <span className="muted" style={{ fontSize: 11.5 }}>
              Warning at 80%
            </span>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: 10,
            }}
          >
            {budgetStatuses.map((b) => {
              const barColor =
                b.level === "over"
                  ? "var(--danger)"
                  : b.level === "warn"
                    ? "#f59e0b"
                    : "var(--accent)";
              return (
                <div
                  key={b.cat}
                  style={{
                    padding: "9px 11px",
                    borderRadius: 11,
                    border:
                      b.level === "over"
                        ? "1px solid rgba(248, 113, 113, 0.5)"
                        : b.level === "warn"
                          ? "1px solid rgba(245, 158, 11, 0.45)"
                          : "1px solid var(--line)",
                    background: "var(--bg-elevated)",
                    display: "grid",
                    gap: 5,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 6,
                      fontSize: 12.5,
                    }}
                  >
                    <strong>{b.cat}</strong>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span
                        style={{
                          fontFamily: "var(--font-mono)",
                          fontSize: 11.5,
                          fontWeight: 700,
                          color:
                            b.level === "over"
                              ? "var(--danger)"
                              : b.level === "warn"
                                ? "#f59e0b"
                                : "var(--accent-text)",
                        }}
                      >
                        {b.pct}%{b.level === "over" ? " Over!" : b.level === "warn" ? " Warning" : ""}
                      </span>
                      <button
                        type="button"
                        className="btn-icon no-print"
                        style={{ width: 20, height: 20 }}
                        title={`Remove ${b.cat} budget`}
                        onClick={() => handleRemoveBudget(b.cat)}
                      >
                        <X size={11} />
                      </button>
                    </div>
                  </div>
                  <div
                    style={{
                      height: 6,
                      borderRadius: 999,
                      background: "var(--surface)",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.min(100, b.pct)}%`,
                        height: "100%",
                        background: barColor,
                        transition: "width 0.2s ease",
                      }}
                    />
                  </div>
                  <span className="muted" style={{ fontSize: 11, fontFamily: "var(--font-mono)" }}>
                    {formatMoney(b.spent, currency)} / {formatMoney(b.limit, currency)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Collapsible Custom Categories Manager */}
      {showCatManager && (
        <div className="panel no-print" style={{ display: "grid", gap: 10 }}>
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <h2>
              <Tag size={15} style={{ color: "var(--accent)" }} />
              Finance Categories
            </h2>
            <button
              type="button"
              className="btn-icon"
              onClick={() => setShowCatManager(false)}
              aria-label="Close categories"
            >
              <X size={15} />
            </button>
          </div>
          <form onSubmit={handleAddCategory} style={{ display: "flex", gap: 8 }}>
            <input
              className="input"
              style={{ flex: 1, padding: "8px 11px", fontSize: 13 }}
              value={newCatInput}
              onChange={(e) => setNewCatInput(e.target.value)}
              placeholder="Create category (e.g. Fuel, Tuition, Rent, Coffee…)"
              maxLength={40}
            />
            <button
              type="submit"
              className="btn-primary-sm"
              disabled={!newCatInput.trim()}
            >
              <Plus size={14} />
              Add
            </button>
          </form>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {allCategories.map((cat) => {
              const isCustom = customCategories.includes(cat);
              return (
                <span
                  key={cat}
                  className="pill"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "4px 9px",
                  }}
                >
                  {cat}
                  {isCustom && (
                    <button
                      type="button"
                      style={{
                        border: 0,
                        background: "transparent",
                        color: "inherit",
                        padding: 0,
                        cursor: "pointer",
                        display: "inline-flex",
                      }}
                      onClick={() => handleRemoveCustomCategory(cat)}
                      aria-label={`Remove ${cat}`}
                    >
                      <X size={11} />
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Search & Filters for Ledger / Board */}
      {(tab === "ledger" || tab === "board") && (
        <div className="panel no-print" style={{ padding: 12 }}>
          <div className="tasks-filter-row">
            <div className="tasks-search-wrap">
              <Search size={14} />
              <input
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Search expenses, income, categories…"
              />
              {queryText && (
                <button
                  type="button"
                  className="search-clear"
                  onClick={() => setQueryText("")}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <select
              className="select-pill"
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as "all" | FinanceType)
              }
            >
              <option value="all">All types</option>
              <option value="expense">Expenses</option>
              <option value="income">Income</option>
            </select>

            <select
              className="select-pill"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">All categories</option>
              {allCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {tab === "ledger" && (
              <select
                className="select-pill"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as "all" | FinanceStatus)
                }
              >
                <option value="all">All statuses</option>
                {(Object.keys(FINANCE_STATUS_LABELS) as FinanceStatus[]).map(
                  (st) => (
                    <option key={st} value={st}>
                      {FINANCE_STATUS_LABELS[st]}
                    </option>
                  )
                )}
              </select>
            )}
          </div>
        </div>
      )}

      {/* TAB 1: LEDGER LIST */}
      {tab === "ledger" && (
        <div className="panel">
          <div className="panel-header">
            <h2>
              <Wallet size={16} style={{ color: "var(--accent)" }} />
              Transactions
            </h2>
            <span className="count-chip">{filtered.length}</span>
          </div>

          {loading ? (
            <div className="empty-state">Loading your finances…</div>
          ) : filtered.length === 0 ? (
            <div className="empty-state">
              No finance entries yet. Click <strong>+ Add entry</strong> to log
              an expense or income.
            </div>
          ) : (
            <div className="finance-list">
              {filtered.map((entry) => {
                const eff = getEffectiveFinanceStatus(entry, today);
                const isPending =
                  eff === "to_be_paid" ||
                  eff === "to_be_received" ||
                  eff === "overdue";
                return (
                  <div key={entry.id} className="finance-row">
                    <div
                      className={`finance-type-icon ${
                        entry.type === "income" ? "is-income" : "is-expense"
                      }`}
                    >
                      {entry.type === "income" ? (
                        <ArrowDownLeft size={15} />
                      ) : (
                        <ArrowUpRight size={15} />
                      )}
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        <strong style={{ fontSize: 13.5 }}>{entry.title}</strong>
                        <span className="pill">{entry.category}</span>
                        <span className={`pill finance-status-${eff}`}>
                          {eff === "overdue" && <AlertTriangle size={10} />}
                          {FINANCE_STATUS_LABELS[eff]}
                        </span>
                      </div>
                      <div className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>
                        {entry.date}
                        {entry.recurring && entry.recurring !== "none"
                          ? ` · Repeats ${entry.recurring}`
                          : ""}
                        {entry.notes ? ` · ${entry.notes}` : ""}
                      </div>
                    </div>

                    <div className="finance-row-right">
                      <strong
                        className={`finance-amount ${
                          entry.type === "income" ? "is-income" : "is-expense"
                        }`}
                      >
                        {entry.type === "income" ? "+" : "-"}
                        {formatMoney(entry.amount, currency)}
                      </strong>
                      <div style={{ display: "flex", gap: 4 }}>
                        {isPending && (
                          <button
                            type="button"
                            className="btn-primary-sm"
                            style={{ padding: "4px 8px", fontSize: 11 }}
                            onClick={() => handleQuickSettle(entry)}
                          >
                            <Check size={12} />
                            {entry.type === "income" ? "Received" : "Paid"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-icon"
                          title="Edit"
                          onClick={() => openEditModal(entry)}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          title="Delete"
                          onClick={() => onDeleteEntry(entry.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: KANBAN BOARD */}
      {tab === "board" && (
        <div className="finance-kanban-board">
          {boardCols.map((col) => {
            const items = filtered.filter(
              (e) => getEffectiveFinanceStatus(e, today) === col.id
            );
            const colTotal = items.reduce((sum, i) => sum + i.amount, 0);
            return (
              <div
                key={col.id}
                className={`kanban-col ${
                  dropCol === col.id ? "is-drop-target" : ""
                }`}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dropCol !== col.id) setDropCol(col.id);
                }}
                onDragLeave={() => {
                  if (dropCol === col.id) setDropCol(null);
                }}
                onDrop={async (e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData("text/plain") || dragId;
                  setDropCol(null);
                  setDragId(null);
                  if (id) {
                    const target = entries.find((item) => item.id === id);
                    const needsReschedule =
                      target &&
                      (col.id === "to_be_paid" || col.id === "to_be_received") &&
                      target.date < today;
                    await onUpdateEntry(id, {
                      status: col.id,
                      ...(needsReschedule ? { date: today } : {}),
                    });
                  }
                }}
              >
                <div className="kanban-col-head">
                  <div>
                    <strong>{col.label}</strong>
                    <div className="muted" style={{ fontSize: 10.5 }}>
                      {formatMoney(colTotal, currency)}
                    </div>
                  </div>
                  <span className="count-chip">{items.length}</span>
                </div>

                <div className="kanban-col-body">
                  {items.length === 0 ? (
                    <div className="kanban-empty muted">Drop entries here</div>
                  ) : (
                    items.map((entry) => (
                      <div
                        key={entry.id}
                        className="kanban-card"
                        draggable
                        onDragStart={(e) => {
                          setDragId(entry.id);
                          e.dataTransfer.setData("text/plain", entry.id);
                        }}
                        onDragEnd={() => {
                          setDragId(null);
                          setDropCol(null);
                        }}
                        onClick={() => openEditModal(entry)}
                      >
                        <div className="kanban-card-title">{entry.title}</div>
                        <strong
                          className={`finance-amount ${
                            entry.type === "income" ? "is-income" : "is-expense"
                          }`}
                          style={{ fontSize: 13 }}
                        >
                          {entry.type === "income" ? "+" : "-"}
                          {formatMoney(entry.amount, currency)}
                        </strong>
                        <div className="kanban-card-meta">
                          <span className="pill">{entry.category}</span>
                          <span className="muted">{entry.date}</span>
                        </div>
                        <div
                          className="kanban-card-actions"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {col.id !== "paid" && entry.type === "expense" && (
                            <button
                              type="button"
                              className="btn-primary-sm"
                              style={{ padding: "3px 8px", fontSize: 10.5 }}
                              onClick={() =>
                                onUpdateEntry(entry.id, { status: "paid" })
                              }
                            >
                              Mark Paid
                            </button>
                          )}
                          {col.id !== "received" && entry.type === "income" && (
                            <button
                              type="button"
                              className="btn-primary-sm"
                              style={{ padding: "3px 8px", fontSize: 10.5 }}
                              onClick={() =>
                                onUpdateEntry(entry.id, { status: "received" })
                              }
                            >
                              Mark Received
                            </button>
                          )}
                          {(col.id === "paid" || col.id === "received") && (
                            <button
                              type="button"
                              className="btn-secondary"
                              style={{ padding: "3px 7px", fontSize: 10.5 }}
                              onClick={() =>
                                onUpdateEntry(entry.id, {
                                  status:
                                    entry.type === "income"
                                      ? "to_be_received"
                                      : "to_be_paid",
                                })
                              }
                            >
                              Reopen
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: FINANCE CALENDAR */}
      {tab === "calendar" && (() => {
        const selectedBucket = entriesByDate.get(selectedCalDate) || {
          items: [],
          forecasts: [],
          events: [],
          income: 0,
          expense: 0,
        };
        return (
          <div className="finance-cal-layout">
            <div className="panel" style={{ display: "grid", gap: 12 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <strong style={{ fontSize: 15 }}>
                  {calMonth.toLocaleDateString("en-US", {
                    month: "long",
                    year: "numeric",
                  })}
                </strong>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() =>
                      setCalMonth(
                        new Date(
                          calMonth.getFullYear(),
                          calMonth.getMonth() - 1,
                          1
                        )
                      )
                    }
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "4px 10px", fontSize: 12 }}
                    onClick={() => {
                      const d = new Date();
                      setCalMonth(new Date(d.getFullYear(), d.getMonth(), 1));
                      setSelectedCalDate(today);
                    }}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() =>
                      setCalMonth(
                        new Date(
                          calMonth.getFullYear(),
                          calMonth.getMonth() + 1,
                          1
                        )
                      )
                    }
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>

              <div className="finance-cal-grid">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                  <div key={d} className="finance-cal-dow muted">
                    {d}
                  </div>
                ))}
                {calendarDays.map((cell, idx) => {
                  if (!cell.dateKey) {
                    return <div key={`empty_${idx}`} className="finance-cal-cell is-empty" />;
                  }
                  const b = entriesByDate.get(cell.dateKey);
                  const isSel = selectedCalDate === cell.dateKey;
                  const isToday = cell.dateKey === today;
                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      className={`finance-cal-cell ${isSel ? "is-selected" : ""} ${
                        isToday ? "is-today" : ""
                      }`}
                      onClick={() => setSelectedCalDate(cell.dateKey!)}
                    >
                      <span className="finance-cal-day">{cell.day}</span>
                      {b && b.income > 0 && (
                        <span className="finance-cal-chip is-income">
                          +{b.income >= 1000 ? `${(b.income / 1000).toFixed(1)}k` : b.income}
                        </span>
                      )}
                      {b && b.expense > 0 && (
                        <span className="finance-cal-chip is-expense">
                          -{b.expense >= 1000 ? `${(b.expense / 1000).toFixed(1)}k` : b.expense}
                        </span>
                      )}
                      {b && (b.forecasts.length > 0 || b.events.length > 0) && (
                        <span
                          className="finance-cal-chip"
                          style={{ color: "var(--accent-text)" }}
                        >
                          ★ {b.forecasts.length + b.events.length} plan
                          {b.forecasts.length + b.events.length > 1 ? "s" : ""}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="panel" style={{ display: "grid", gap: 12, alignContent: "start" }}>
              <div className="panel-header" style={{ marginBottom: 0 }}>
                <h2>{selectedCalDate}</h2>
                <button
                  type="button"
                  className="btn-primary-sm"
                  style={{ padding: "5px 10px", fontSize: 12 }}
                  onClick={() => openNewModal(selectedCalDate)}
                >
                  <Plus size={13} />
                  Add on date
                </button>
              </div>

              <div style={{ display: "flex", gap: 12, fontSize: 12 }}>
                <span className="is-income">
                  In: {formatMoney(selectedBucket.income, currency)}
                </span>
                <span className="is-expense">
                  Out: {formatMoney(selectedBucket.expense, currency)}
                </span>
              </div>

              {selectedBucket.items.length === 0 &&
              selectedBucket.forecasts.length === 0 &&
              selectedBucket.events.length === 0 ? (
                <div className="empty-state">
                  No expenses, income, or planned forecasts for {selectedCalDate}.
                </div>
              ) : (
                <div style={{ display: "grid", gap: 8 }}>
                  {selectedBucket.items.map((e) => {
                    const eff = getEffectiveFinanceStatus(e, today);
                    return (
                      <div
                        key={e.id}
                        className="kanban-card"
                        onClick={() => openEditModal(e)}
                        style={{ cursor: "pointer" }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            gap: 8,
                          }}
                        >
                          <strong style={{ fontSize: 13 }}>{e.title}</strong>
                          <strong
                            className={`finance-amount ${
                              e.type === "income" ? "is-income" : "is-expense"
                            }`}
                          >
                            {e.type === "income" ? "+" : "-"}
                            {formatMoney(e.amount, currency)}
                          </strong>
                        </div>
                        <div className="kanban-card-meta">
                          <span className="pill">{e.category}</span>
                          <span className={`pill finance-status-${eff}`}>
                            {FINANCE_STATUS_LABELS[eff]}
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {selectedBucket.forecasts.map((fc) => (
                    <div
                      key={fc.id}
                      className="kanban-card"
                      style={{
                        borderColor: "var(--accent-border)",
                        cursor: "default",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 8,
                        }}
                      >
                        <strong style={{ fontSize: 13 }}>{fc.title}</strong>
                        <strong
                          className={`finance-amount ${
                            fc.type === "income" ? "is-income" : "is-expense"
                          }`}
                        >
                          {fc.type === "income" ? "+" : "-"}
                          {formatMoney(fc.estimatedAmount, currency)}
                        </strong>
                      </div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 6,
                          flexWrap: "wrap",
                        }}
                      >
                        <div className="kanban-card-meta">
                          <span
                            className="pill"
                            style={{
                              borderColor: "var(--accent-border)",
                              color: "var(--accent-text)",
                            }}
                          >
                            ★ Forecast
                          </span>
                          <span className="pill">{fc.category}</span>
                        </div>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: "3px 8px", fontSize: 10.5 }}
                          onClick={async () => {
                            await onCreateEntry({
                              title: fc.title,
                              type: fc.type,
                              amount: fc.estimatedAmount,
                              category: fc.category,
                              date: selectedCalDate,
                              status:
                                fc.type === "income"
                                  ? "to_be_received"
                                  : "to_be_paid",
                              recurring: "none",
                              notes: fc.notes || "Moved from Future Forecast",
                            });
                            await onUpdateForecasts(
                              forecasts.map((f) =>
                                f.id === fc.id
                                  ? { ...f, convertedToLedger: true }
                                  : f
                              )
                            );
                          }}
                        >
                          To Ledger
                        </button>
                      </div>
                    </div>
                  ))}

                  {selectedBucket.events.map((ev) => {
                    const allocated = ev.items.reduce(
                      (s, i) => s + i.amount,
                      0
                    );
                    return (
                      <div
                        key={ev.id}
                        className="kanban-card"
                        style={{
                          borderColor: "var(--accent-border)",
                          cursor: "pointer",
                        }}
                        onClick={() => setTab("planner")}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            gap: 8,
                          }}
                        >
                          <strong style={{ fontSize: 13 }}>{ev.title}</strong>
                          <strong className="finance-amount">
                            {formatMoney(ev.totalBudget, currency)}
                          </strong>
                        </div>
                        <div className="kanban-card-meta">
                          <span
                            className="pill"
                            style={{
                              borderColor: "var(--accent-border)",
                              color: "var(--accent-text)",
                            }}
                          >
                            ★ Event Budget
                          </span>
                          <span className="muted">
                            {formatMoney(allocated, currency)} allocated ·{" "}
                            {ev.items.length} item(s)
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* TAB 4: FINANCIAL PLANS, FUTURE FORECAST & EVENT BUDGETS */}
      {tab === "planner" && (
        <FinancePlannerTab
          currency={currency}
          monthExpense={kpi.monthExpense}
          monthIncome={kpi.monthIncome}
          categories={allCategories}
          plan={plan}
          forecasts={forecasts}
          events={events}
          onUpdatePlan={onUpdatePlan}
          onUpdateForecasts={onUpdateForecasts}
          onUpdateEvents={onUpdateEvents}
          onCreateEntry={onCreateEntry}
        />
      )}

      {/* TAB 5: WEEKLY / MONTHLY / YEARLY REPORTS */}
      {tab === "reports" && (
        <div style={{ display: "grid", gap: 16 }}>
          <div
            className="panel no-print"
            style={{
              padding: 12,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <div className="segmented">
                {(["weekly", "monthly", "yearly"] as ReportPeriod[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={reportPeriod === p ? "active" : ""}
                    onClick={() => setReportPeriod(p)}
                    style={{ textTransform: "capitalize" }}
                  >
                    {p}
                  </button>
                ))}
              </div>

              {reportPeriod === "monthly" && (
                <input
                  type="month"
                  className="select-pill"
                  value={reportMonth}
                  onChange={(e) => setReportMonth(e.target.value)}
                />
              )}

              {reportPeriod === "yearly" && (
                <select
                  className="select-pill"
                  value={reportYear}
                  onChange={(e) => setReportYear(e.target.value)}
                >
                  {[0, 1, 2, 3].map((offset) => {
                    const y = String(new Date().getFullYear() - offset);
                    return (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    );
                  })}
                </select>
              )}
            </div>

            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={handleExportCsv}
                disabled={reportData.count === 0}
              >
                <Download size={14} />
                Export CSV
              </button>
              <button
                type="button"
                className="btn-primary-sm"
                onClick={() => window.print()}
              >
                <Printer size={14} />
                Print Report
              </button>
            </div>
          </div>

          <div className="finance-kpi-grid">
            <div className="panel finance-kpi-card">
              <span className="muted" style={{ fontSize: 12 }}>
                Total Income
              </span>
              <strong className="finance-kpi-val is-income">
                {formatMoney(reportData.income, currency)}
              </strong>
            </div>
            <div className="panel finance-kpi-card">
              <span className="muted" style={{ fontSize: 12 }}>
                Total Expenses
              </span>
              <strong className="finance-kpi-val is-expense">
                {formatMoney(reportData.expense, currency)}
              </strong>
            </div>
            <div className="panel finance-kpi-card">
              <span className="muted" style={{ fontSize: 12 }}>
                Net Savings
              </span>
              <strong
                className="finance-kpi-val"
                style={{
                  color:
                    reportData.net >= 0 ? "var(--accent-text)" : "var(--danger)",
                }}
              >
                {reportData.net >= 0 ? "+" : "-"}
                {formatMoney(Math.abs(reportData.net), currency)}
              </strong>
            </div>
            <div className="panel finance-kpi-card">
              <span className="muted" style={{ fontSize: 12 }}>
                Savings Rate
              </span>
              <strong className="finance-kpi-val">
                {reportData.savingsRate}%
              </strong>
              <span className="muted" style={{ fontSize: 11 }}>
                {reportData.count} transaction(s)
              </span>
            </div>
          </div>

          <div className="overview-grid" style={{ marginTop: 0 }}>
            <div className="panel" style={{ display: "grid", gap: 12 }}>
              <div className="panel-header" style={{ marginBottom: 0 }}>
                <h2>Expenses by Category</h2>
              </div>
              {reportData.expenseCats.length === 0 ? (
                <div className="empty-state">No expenses in this period.</div>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {reportData.expenseCats.map(([cat, total]) => {
                    const pct =
                      reportData.expense > 0
                        ? Math.round((total / reportData.expense) * 100)
                        : 0;
                    return (
                      <div key={cat} style={{ display: "grid", gap: 4 }}>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: 12.5,
                          }}
                        >
                          <span>{cat}</span>
                          <span style={{ fontFamily: "var(--font-mono)" }}>
                            {formatMoney(total, currency)} ({pct}%)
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
                              background: "var(--danger)",
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="panel" style={{ display: "grid", gap: 12 }}>
              <div className="panel-header" style={{ marginBottom: 0 }}>
                <h2>Income by Category</h2>
              </div>
              {reportData.incomeCats.length === 0 ? (
                <div className="empty-state">No income logged in this period.</div>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {reportData.incomeCats.map(([cat, total]) => {
                    const pct =
                      reportData.income > 0
                        ? Math.round((total / reportData.income) * 100)
                        : 0;
                    return (
                      <div key={cat} style={{ display: "grid", gap: 4 }}>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: 12.5,
                          }}
                        >
                          <span>{cat}</span>
                          <span style={{ fontFamily: "var(--font-mono)" }}>
                            {formatMoney(total, currency)} ({pct}%)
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
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Finance Entry Modal */}
      {modalOpen && (
        <div
          className="modal-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-label={editingId ? "Edit finance entry" : "Add finance entry"}
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="modal-card" style={{ maxWidth: 480 }}>
            <div className="panel-header" style={{ marginBottom: 14 }}>
              <h2>
                <Wallet size={16} style={{ color: "var(--accent)" }} />
                {editingId ? "Edit entry" : "Add Expense / Income"}
              </h2>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmitEntry} style={{ display: "grid", gap: 12 }}>
              <div className="segmented" style={{ width: "100%" }}>
                <button
                  type="button"
                  style={{ flex: 1 }}
                  className={formType === "expense" ? "active" : ""}
                  onClick={() => {
                    setFormType("expense");
                    if (formStatus === "received") setFormStatus("paid");
                    if (formStatus === "to_be_received")
                      setFormStatus("to_be_paid");
                  }}
                >
                  Expense
                </button>
                <button
                  type="button"
                  style={{ flex: 1 }}
                  className={formType === "income" ? "active" : ""}
                  onClick={() => {
                    setFormType("income");
                    if (formStatus === "paid") setFormStatus("received");
                    if (formStatus === "to_be_paid")
                      setFormStatus("to_be_received");
                  }}
                >
                  Income
                </button>
              </div>

              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="fin-title">Title / Description</label>
                <input
                  id="fin-title"
                  autoFocus
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder={
                    formType === "income"
                      ? "e.g., Monthly Salary, Freelance payout…"
                      : "e.g., Uber to office, Groceries, Dinner…"
                  }
                  maxLength={160}
                  required
                />
              </div>

              <div className="drawer-grid-2">
                <div className="field" style={{ margin: 0 }}>
                  <label htmlFor="fin-amount">Amount ({currency})</label>
                  <input
                    id="fin-amount"
                    type="number"
                    min="0"
                    step="any"
                    value={formAmount}
                    onChange={(e) => setFormAmount(e.target.value)}
                    placeholder="0.00"
                    required
                  />
                </div>

                <div className="field" style={{ margin: 0 }}>
                  <label htmlFor="fin-date">Date</label>
                  <input
                    id="fin-date"
                    type="date"
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="drawer-grid-2">
                <div className="field" style={{ margin: 0 }}>
                  <label htmlFor="fin-cat">Category</label>
                  <select
                    id="fin-cat"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                  >
                    {allCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field" style={{ margin: 0 }}>
                  <label htmlFor="fin-status">Status</label>
                  <select
                    id="fin-status"
                    value={formStatus}
                    onChange={(e) =>
                      setFormStatus(e.target.value as FinanceStatus)
                    }
                  >
                    {(Object.keys(FINANCE_STATUS_LABELS) as FinanceStatus[]).map(
                      (st) => (
                        <option key={st} value={st}>
                          {FINANCE_STATUS_LABELS[st]}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div className="drawer-grid-2">
                <div className="field" style={{ margin: 0 }}>
                  <label htmlFor="fin-rec">Repeats</label>
                  <select
                    id="fin-rec"
                    value={formRecurring}
                    onChange={(e) =>
                      setFormRecurring(
                        e.target.value as
                          | "none"
                          | "daily"
                          | "weekly"
                          | "monthly"
                          | "yearly"
                      )
                    }
                  >
                    <option value="none">One-time</option>
                    <option value="daily">Daily (Date range)</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </div>

                {!editingId && formRecurring !== "none" && (
                  <div className="field" style={{ margin: 0 }}>
                    <label htmlFor="fin-end-date">Until date (optional)</label>
                    <input
                      id="fin-end-date"
                      type="date"
                      min={formDate}
                      value={formEndDate}
                      onChange={(e) => setFormEndDate(e.target.value)}
                    />
                  </div>
                )}
              </div>

              {!editingId && recurringPreviewCount > 1 && (
                <div
                  className="pill"
                  style={{
                    borderColor: "var(--accent-border)",
                    color: "var(--accent-text)",
                    padding: "6px 10px",
                    fontSize: 12,
                  }}
                >
                  Will create <strong>{recurringPreviewCount} entries</strong> (
                  {formDate} → {formEndDate}) · Total{" "}
                  {formatMoney(
                    (Number(formAmount) || 0) * recurringPreviewCount,
                    currency
                  )}
                </div>
              )}

              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="fin-notes">Notes (optional)</label>
                <textarea
                  id="fin-notes"
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Receipt details, payment method, split info…"
                  maxLength={2000}
                />
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 8,
                  marginTop: 4,
                }}
              >
                <div>
                  {editingId && (
                    <button
                      type="button"
                      className="btn-danger-sm"
                      onClick={async () => {
                        await onDeleteEntry(editingId);
                        setModalOpen(false);
                      }}
                    >
                      <Trash2 size={13} />
                      Delete
                    </button>
                  )}
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn-primary-sm"
                    disabled={saving || !formTitle.trim() || !formAmount}
                  >
                    {saving
                      ? "Saving…"
                      : editingId
                        ? "Save changes"
                        : "Save entry"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

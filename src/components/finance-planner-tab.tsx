"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  ArrowRightCircle,
  Calendar as CalendarIcon,
  Check,
  Compass,
  PartyPopper,
  PiggyBank,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { addDaysKey, todayKey } from "@/lib/date-utils";
import {
  FinanceEntry,
  FinanceEventBudget,
  FinanceForecastItem,
  FinancePlan,
  FinanceType,
} from "@/types/mono";
import { formatMoney } from "./finance-view";

interface FinancePlannerTabProps {
  currency: string;
  monthExpense: number;
  monthIncome: number;
  categories: string[];
  plan?: FinancePlan;
  forecasts: FinanceForecastItem[];
  events: FinanceEventBudget[];
  onUpdatePlan: (plan: FinancePlan) => Promise<void>;
  onUpdateForecasts: (items: FinanceForecastItem[]) => Promise<void>;
  onUpdateEvents: (events: FinanceEventBudget[]) => Promise<void>;
  onCreateEntry: (
    payload: Omit<FinanceEntry, "id" | "createdAt" | "updatedAt">
  ) => Promise<void>;
}

function monthsAway(targetMonth: string, currentMonth: string): number {
  const [ty, tm] = targetMonth.split("-").map(Number);
  const [cy, cm] = currentMonth.split("-").map(Number);
  if (!ty || !tm || !cy || !cm) return 1;
  return Math.max(1, (ty - cy) * 12 + (tm - cm));
}

export function FinancePlannerTab({
  currency,
  monthExpense,
  monthIncome,
  categories,
  plan,
  forecasts,
  events,
  onUpdatePlan,
  onUpdateForecasts,
  onUpdateEvents,
  onCreateEntry,
}: FinancePlannerTabProps) {
  const today = todayKey();
  const currentMonth = today.slice(0, 7);

  // 1. Monthly Financial Plan state
  const [planIncome, setPlanIncome] = useState(
    plan?.monthlyIncome ? String(plan.monthlyIncome) : ""
  );
  const [planSavePct, setPlanSavePct] = useState(
    String(plan?.savingsTargetPercent ?? 20)
  );
  const [planSavedMsg, setPlanSavedMsg] = useState(false);

  useEffect(() => {
    if (plan?.monthlyIncome !== undefined) {
      setPlanIncome(plan.monthlyIncome ? String(plan.monthlyIncome) : "");
    }
    if (plan?.savingsTargetPercent !== undefined) {
      setPlanSavePct(String(plan.savingsTargetPercent));
    }
  }, [plan?.monthlyIncome, plan?.savingsTargetPercent]);

  // 2. Future Experience / Forecast form state
  const [fcTitle, setFcTitle] = useState("");
  const [fcType, setFcType] = useState<FinanceType>("expense");
  const [fcAmount, setFcAmount] = useState("");
  const [fcDate, setFcDate] = useState(() => addDaysKey(todayKey(), 30));
  const [fcCat, setFcCat] = useState(categories[0] || "Other");
  const [fcNotes, setFcNotes] = useState("");

  // 3. Event Budget Planner state
  const [evTitle, setEvTitle] = useState("");
  const [evBudget, setEvBudget] = useState("");
  const [evDate, setEvDate] = useState("");
  const [lineDrafts, setLineDrafts] = useState<
    Record<string, { title: string; amount: string }>
  >({});

  // Plan metrics
  const effectiveMonthlyIncome =
    plan?.monthlyIncome && plan.monthlyIncome > 0
      ? plan.monthlyIncome
      : monthIncome;
  const savePct = Math.min(100, Math.max(0, plan?.savingsTargetPercent ?? 20));
  const savingsGoalAmt = Math.round((effectiveMonthlyIncome * savePct) / 100);
  const safeToSpendAmt = Math.max(0, effectiveMonthlyIncome - savingsGoalAmt);
  const spendProgressPct =
    safeToSpendAmt > 0 ? Math.round((monthExpense / safeToSpendAmt) * 100) : 0;

  const handleSavePlan = async (e: FormEvent) => {
    e.preventDefault();
    const inc = Number(planIncome) || 0;
    const pct = Math.min(100, Math.max(0, Number(planSavePct) || 0));
    await onUpdatePlan({
      monthlyIncome: inc,
      savingsTargetPercent: pct,
    });
    setPlanSavedMsg(true);
    setTimeout(() => setPlanSavedMsg(false), 2500);
  };

  const handleAddForecast = async (e: FormEvent) => {
    e.preventDefault();
    const amt = Number(fcAmount);
    if (!fcTitle.trim() || !Number.isFinite(amt) || amt <= 0) return;
    const nextItem: FinanceForecastItem = {
      id: `fc_${Date.now()}`,
      title: fcTitle.trim().slice(0, 140),
      type: fcType,
      estimatedAmount: amt,
      targetMonth: fcDate || today,
      category: fcCat || "Other",
      notes: fcNotes.trim().slice(0, 300),
      convertedToLedger: false,
    };
    const next = [...forecasts, nextItem].sort((a, b) =>
      a.targetMonth.localeCompare(b.targetMonth)
    );
    await onUpdateForecasts(next);
    setFcTitle("");
    setFcAmount("");
    setFcNotes("");
  };

  const handleConvertForecast = async (item: FinanceForecastItem) => {
    const entryDate = /^\d{4}-\d{2}-\d{2}$/.test(item.targetMonth)
      ? item.targetMonth
      : item.targetMonth === currentMonth
        ? today
        : `${item.targetMonth}-01`;
    await onCreateEntry({
      title: item.title,
      type: item.type,
      amount: item.estimatedAmount,
      category: item.category,
      date: entryDate,
      status: item.type === "income" ? "to_be_received" : "to_be_paid",
      recurring: "none",
      notes: item.notes || "Moved from Future Forecast",
    });
    await onUpdateForecasts(
      forecasts.map((f) =>
        f.id === item.id ? { ...f, convertedToLedger: true } : f
      )
    );
  };

  const handleCreateEvent = async (e: FormEvent) => {
    e.preventDefault();
    const budget = Number(evBudget);
    if (!evTitle.trim() || !Number.isFinite(budget) || budget <= 0) return;
    const nextEv: FinanceEventBudget = {
      id: `ev_${Date.now()}`,
      title: evTitle.trim().slice(0, 140),
      date: evDate || null,
      totalBudget: budget,
      items: [],
      createdAt: new Date().toISOString(),
    };
    await onUpdateEvents([nextEv, ...events]);
    setEvTitle("");
    setEvBudget("");
    setEvDate("");
  };

  const handleAddEventLine = async (eventId: string) => {
    const draft = lineDrafts[eventId];
    const amt = Number(draft?.amount);
    if (!draft?.title?.trim() || !Number.isFinite(amt) || amt < 0) return;
    const next = events.map((ev) =>
      ev.id === eventId
        ? {
            ...ev,
            items: [
              ...ev.items,
              {
                id: `li_${Date.now()}`,
                title: draft.title.trim().slice(0, 120),
                amount: amt,
                paid: false,
                loggedToLedger: false,
              },
            ],
          }
        : ev
    );
    await onUpdateEvents(next);
    setLineDrafts((prev) => ({ ...prev, [eventId]: { title: "", amount: "" } }));
  };

  const handleToggleEventLinePaid = async (eventId: string, lineId: string) => {
    const next = events.map((ev) =>
      ev.id === eventId
        ? {
            ...ev,
            items: ev.items.map((li) =>
              li.id === lineId ? { ...li, paid: !li.paid } : li
            ),
          }
        : ev
    );
    await onUpdateEvents(next);
  };

  const handleDeleteEventLine = async (eventId: string, lineId: string) => {
    const next = events.map((ev) =>
      ev.id === eventId
        ? { ...ev, items: ev.items.filter((li) => li.id !== lineId) }
        : ev
    );
    await onUpdateEvents(next);
  };

  const handleLogEventLineToLedger = async (
    ev: FinanceEventBudget,
    lineId: string
  ) => {
    const item = ev.items.find((i) => i.id === lineId);
    if (!item || item.loggedToLedger) return;
    await onCreateEntry({
      title: `${ev.title} — ${item.title}`,
      type: "expense",
      amount: item.amount,
      category: "Entertainment",
      date: ev.date || today,
      status: item.paid ? "paid" : "to_be_paid",
      recurring: "none",
      notes: `Event budget item for ${ev.title}`,
    });
    const next = events.map((eObj) =>
      eObj.id === ev.id
        ? {
            ...eObj,
            items: eObj.items.map((li) =>
              li.id === lineId ? { ...li, loggedToLedger: true } : li
            ),
          }
        : eObj
    );
    await onUpdateEvents(next);
  };

  const forecastTotals = useMemo(() => {
    const active = forecasts.filter((f) => !f.convertedToLedger);
    const outTotal = active
      .filter((f) => f.type === "expense")
      .reduce((s, f) => s + f.estimatedAmount, 0);
    const inTotal = active
      .filter((f) => f.type === "income")
      .reduce((s, f) => s + f.estimatedAmount, 0);
    const monthlySaveNeeded = active
      .filter((f) => f.type === "expense")
      .reduce(
        (s, f) => s + f.estimatedAmount / monthsAway(f.targetMonth, currentMonth),
        0
      );
    return {
      count: active.length,
      outTotal,
      inTotal,
      monthlySaveNeeded: Math.round(monthlySaveNeeded),
    };
  }, [forecasts, currentMonth]);

  return (
    <div style={{ display: "grid", gap: 18 }}>
      {/* SECTION 1: MONTHLY INCOME & SAVINGS PLANNER */}
      <div className="panel" style={{ display: "grid", gap: 14 }}>
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <h2>
            <PiggyBank size={16} style={{ color: "var(--accent)" }} />
            Monthly Financial Plan (Income &amp; Savings Goal)
          </h2>
          {planSavedMsg && (
            <span className="pill" style={{ color: "var(--accent-text)" }}>
              Plan saved ✓
            </span>
          )}
        </div>

        <form
          onSubmit={handleSavePlan}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
            gap: 10,
            alignItems: "end",
          }}
        >
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="plan-income">Planned Monthly Income ({currency})</label>
            <input
              id="plan-income"
              type="number"
              min="0"
              step="any"
              value={planIncome}
              onChange={(e) => setPlanIncome(e.target.value)}
              placeholder="e.g. 150000"
            />
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="plan-save-pct">Savings Target (%)</label>
            <input
              id="plan-save-pct"
              type="number"
              min="0"
              max="100"
              value={planSavePct}
              onChange={(e) => setPlanSavePct(e.target.value)}
              placeholder="20"
            />
          </div>
          <button
            type="submit"
            className="btn-primary-sm"
            style={{ height: 40, justifyContent: "center" }}
          >
            Save Plan
          </button>
        </form>

        {effectiveMonthlyIncome > 0 && (
          <div style={{ display: "grid", gap: 10 }}>
            <div className="finance-kpi-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
              <div className="panel finance-kpi-card" style={{ background: "var(--bg-elevated)" }}>
                <span className="muted" style={{ fontSize: 11.5 }}>Savings Target ({savePct}%)</span>
                <strong className="finance-kpi-val is-income" style={{ fontSize: 16 }}>
                  {formatMoney(savingsGoalAmt, currency)}
                </strong>
              </div>
              <div className="panel finance-kpi-card" style={{ background: "var(--bg-elevated)" }}>
                <span className="muted" style={{ fontSize: 11.5 }}>Safe-to-Spend Allowance</span>
                <strong className="finance-kpi-val" style={{ fontSize: 16, color: "var(--accent-text)" }}>
                  {formatMoney(safeToSpendAmt, currency)}
                </strong>
              </div>
              <div className="panel finance-kpi-card" style={{ background: "var(--bg-elevated)" }}>
                <span className="muted" style={{ fontSize: 11.5 }}>Spent This Month</span>
                <strong
                  className="finance-kpi-val"
                  style={{
                    fontSize: 16,
                    color: spendProgressPct >= 100 ? "var(--danger)" : "var(--text)",
                  }}
                >
                  {formatMoney(monthExpense, currency)} ({spendProgressPct}%)
                </strong>
              </div>
            </div>

            <div style={{ display: "grid", gap: 4 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
                <span className="muted">
                  {spendProgressPct <= 100
                    ? `${formatMoney(Math.max(0, safeToSpendAmt - monthExpense), currency)} left to stay on track for your savings goal`
                    : `Over safe-to-spend allowance by ${formatMoney(monthExpense - safeToSpendAmt, currency)}`}
                </span>
                <span style={{ fontFamily: "var(--font-mono)" }}>
                  {spendProgressPct}%
                </span>
              </div>
              <div style={{ height: 7, borderRadius: 999, background: "var(--bg-elevated)", overflow: "hidden" }}>
                <div
                  style={{
                    width: `${Math.min(100, spendProgressPct)}%`,
                    height: "100%",
                    background:
                      spendProgressPct >= 100
                        ? "var(--danger)"
                        : spendProgressPct >= 80
                          ? "#f59e0b"
                          : "var(--accent)",
                    transition: "width 0.2s ease",
                  }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* SECTION 2: FUTURE EXPERIENCES & FORECAST */}
      <div className="panel" style={{ display: "grid", gap: 14 }}>
        <div className="panel-header" style={{ marginBottom: 0, flexWrap: "wrap" }}>
          <h2>
            <Compass size={16} style={{ color: "var(--accent)" }} />
            Future Experiences &amp; Forecast
          </h2>
          {forecastTotals.count > 0 && (
            <span className="pill" style={{ color: "var(--accent-text)" }}>
              Save ~{formatMoney(forecastTotals.monthlySaveNeeded, currency)}/mo to stay ready
            </span>
          )}
        </div>
        <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>
          Plan upcoming trips, experiences, gifts, or future expenses/income without affecting this month&apos;s Ledger — then move them to your Ledger in 1 click when they happen.
        </p>

        <form onSubmit={handleAddForecast} style={{ display: "grid", gap: 10 }}>
          <div className="quick-add-main">
            <input
              value={fcTitle}
              onChange={(e) => setFcTitle(e.target.value)}
              placeholder="e.g., Trip to Ella, Concert tickets, New phone, Expected bonus…"
              maxLength={140}
            />
            <button
              type="submit"
              className="btn-primary-sm"
              disabled={!fcTitle.trim() || !fcAmount || Number(fcAmount) <= 0}
            >
              <Plus size={14} />
              Add forecast
            </button>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <select
              className="select-pill"
              value={fcType}
              onChange={(e) => setFcType(e.target.value as FinanceType)}
            >
              <option value="expense">Future Expense / Experience</option>
              <option value="income">Expected Future Income</option>
            </select>
            <input
              type="number"
              min="1"
              step="any"
              className="input"
              style={{ width: 150, padding: "6px 10px", fontSize: 12.5 }}
              value={fcAmount}
              onChange={(e) => setFcAmount(e.target.value)}
              placeholder={`Est. ${currency}`}
            />
            <label className="date-field-pill">
              <CalendarIcon size={12} />
              <span>Date</span>
              <input
                type="date"
                value={fcDate}
                onChange={(e) => setFcDate(e.target.value)}
                aria-label="Target date"
              />
            </label>
            <select
              className="select-pill"
              value={fcCat}
              onChange={(e) => setFcCat(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </form>

        {forecasts.length === 0 ? (
          <div className="empty-state">
            No future experiences or forecasts added yet. Plan something exciting above!
          </div>
        ) : (
          <div className="finance-list">
            {forecasts.map((item) => {
              const mAway = monthsAway(item.targetMonth, currentMonth);
              const perMonth = Math.round(item.estimatedAmount / mAway);
              return (
                <div
                  key={item.id}
                  className="finance-row"
                  style={{ opacity: item.convertedToLedger ? 0.65 : 1 }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: 13.5 }}>{item.title}</strong>
                      <span className="pill">{item.category}</span>
                      <span className="pill">{item.targetMonth}</span>
                      {item.convertedToLedger && (
                        <span className="pill finance-status-paid">In Ledger ✓</span>
                      )}
                    </div>
                    <div className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>
                      {item.type === "expense" && !item.convertedToLedger
                        ? `~${mAway} month${mAway > 1 ? "s" : ""} away · Set aside ${formatMoney(perMonth, currency)}/mo`
                        : item.type === "income"
                          ? `Expected income in ${item.targetMonth}`
                          : "Moved to Finance Ledger"}
                    </div>
                  </div>
                  <div className="finance-row-right">
                    <strong
                      className={`finance-amount ${
                        item.type === "income" ? "is-income" : "is-expense"
                      }`}
                    >
                      {item.type === "income" ? "+" : "-"}
                      {formatMoney(item.estimatedAmount, currency)}
                    </strong>
                    <div style={{ display: "flex", gap: 4 }}>
                      {!item.convertedToLedger && (
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: "4px 8px", fontSize: 11 }}
                          title="Move into Finance Ledger"
                          onClick={() => handleConvertForecast(item)}
                        >
                          <ArrowRightCircle size={12} />
                          To Ledger
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-icon"
                        title="Delete forecast"
                        onClick={() =>
                          onUpdateForecasts(
                            forecasts.filter((f) => f.id !== item.id)
                          )
                        }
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

      {/* SECTION 3: EVENT BUDGET PLANNERS (ADD LINE ITEMS ONE BY ONE) */}
      <div className="panel" style={{ display: "grid", gap: 14 }}>
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <h2>
            <PartyPopper size={16} style={{ color: "var(--accent)" }} />
            Event Budget Planners
          </h2>
          <span className="count-chip">{events.length}</span>
        </div>
        <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>
          Create a dedicated budget for any trip, birthday, wedding, or special event — then add expenses one by one to track how much budget remains.
        </p>

        <form onSubmit={handleCreateEvent} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            className="input"
            style={{ flex: 1, minWidth: 180, padding: "8px 11px", fontSize: 13 }}
            value={evTitle}
            onChange={(e) => setEvTitle(e.target.value)}
            placeholder="Event name (e.g., Birthday Dinner, Kandy Trip…)"
            maxLength={140}
          />
          <input
            type="number"
            min="1"
            step="any"
            className="input"
            style={{ width: 150, padding: "8px 11px", fontSize: 13 }}
            value={evBudget}
            onChange={(e) => setEvBudget(e.target.value)}
            placeholder={`Budget (${currency})`}
          />
          <label className="date-field-pill">
            <CalendarIcon size={12} />
            <span>Date</span>
            <input
              type="date"
              value={evDate}
              onChange={(e) => setEvDate(e.target.value)}
            />
          </label>
          <button
            type="submit"
            className="btn-primary-sm"
            disabled={!evTitle.trim() || !evBudget || Number(evBudget) <= 0}
          >
            <Plus size={14} />
            Create event
          </button>
        </form>

        {events.length === 0 ? (
          <div className="empty-state">
            No event budgets yet. Add an upcoming event above and break down its expenses one by one!
          </div>
        ) : (
          <div className="spaces-grid">
            {events.map((ev) => {
              const allocated = ev.items.reduce((s, i) => s + i.amount, 0);
              const remaining = ev.totalBudget - allocated;
              const pct =
                ev.totalBudget > 0
                  ? Math.round((allocated / ev.totalBudget) * 100)
                  : 0;
              const draft = lineDrafts[ev.id] || { title: "", amount: "" };
              return (
                <div
                  key={ev.id}
                  className="panel"
                  style={{
                    background: "var(--bg-elevated)",
                    display: "grid",
                    gap: 10,
                    alignContent: "start",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: 14, display: "block" }}>{ev.title}</strong>
                      <span className="muted" style={{ fontSize: 11.5 }}>
                        Budget: {formatMoney(ev.totalBudget, currency)}
                        {ev.date ? ` · ${ev.date}` : ""}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn-icon"
                      title="Delete event"
                      onClick={() =>
                        onUpdateEvents(events.filter((x) => x.id !== ev.id))
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  {/* Event Budget Bar */}
                  <div style={{ display: "grid", gap: 4 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
                      <span
                        style={{
                          color: remaining < 0 ? "var(--danger)" : "var(--muted)",
                        }}
                      >
                        {remaining >= 0
                          ? `${formatMoney(remaining, currency)} left`
                          : `Over by ${formatMoney(Math.abs(remaining), currency)}`}
                      </span>
                      <span style={{ fontFamily: "var(--font-mono)" }}>{pct}%</span>
                    </div>
                    <div style={{ height: 6, borderRadius: 999, background: "var(--surface)", overflow: "hidden" }}>
                      <div
                        style={{
                          width: `${Math.min(100, pct)}%`,
                          height: "100%",
                          background:
                            pct >= 100
                              ? "var(--danger)"
                              : pct >= 80
                                ? "#f59e0b"
                                : "var(--accent)",
                        }}
                      />
                    </div>
                  </div>

                  {/* Line Items */}
                  {ev.items.length > 0 && (
                    <div style={{ display: "grid", gap: 6 }}>
                      {ev.items.map((li) => (
                        <div
                          key={li.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 6,
                            fontSize: 12,
                            padding: "5px 8px",
                            borderRadius: 8,
                            background: "var(--surface)",
                            border: "1px solid var(--line)",
                          }}
                        >
                          <label
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                              cursor: "pointer",
                              minWidth: 0,
                              flex: 1,
                              textDecoration: li.paid ? "line-through" : "none",
                              opacity: li.paid ? 0.65 : 1,
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={li.paid}
                              onChange={() =>
                                handleToggleEventLinePaid(ev.id, li.id)
                              }
                            />
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                              {li.title}
                            </span>
                          </label>
                          <span style={{ fontFamily: "var(--font-mono)", fontSize: 11.5 }}>
                            {formatMoney(li.amount, currency)}
                          </span>
                          <div style={{ display: "flex", gap: 2 }}>
                            {!li.loggedToLedger ? (
                              <button
                                type="button"
                                className="btn-icon"
                                style={{ width: 22, height: 22 }}
                                title="Log to Finance Ledger"
                                onClick={() =>
                                  handleLogEventLineToLedger(ev, li.id)
                                }
                              >
                                <Sparkles size={11} />
                              </button>
                            ) : (
                              <Check size={12} style={{ color: "var(--accent-text)" }} />
                            )}
                            <button
                              type="button"
                              className="btn-icon"
                              style={{ width: 22, height: 22 }}
                              title="Remove item"
                              onClick={() => handleDeleteEventLine(ev.id, li.id)}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Add Line Item One by One */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleAddEventLine(ev.id);
                    }}
                    style={{ display: "flex", gap: 6 }}
                  >
                    <input
                      className="input"
                      style={{ flex: 1, minWidth: 0, padding: "6px 8px", fontSize: 12 }}
                      value={draft.title}
                      onChange={(e) =>
                        setLineDrafts((prev) => ({
                          ...prev,
                          [ev.id]: { ...draft, title: e.target.value },
                        }))
                      }
                      placeholder="Add expense item…"
                      maxLength={120}
                    />
                    <input
                      type="number"
                      min="0"
                      step="any"
                      className="input"
                      style={{ width: 84, padding: "6px 8px", fontSize: 12 }}
                      value={draft.amount}
                      onChange={(e) =>
                        setLineDrafts((prev) => ({
                          ...prev,
                          [ev.id]: { ...draft, amount: e.target.value },
                        }))
                      }
                      placeholder="Cost"
                    />
                    <button
                      type="submit"
                      className="btn-secondary"
                      style={{ padding: "6px 9px", fontSize: 12 }}
                      disabled={!draft.title.trim() || !draft.amount}
                    >
                      <Plus size={13} />
                    </button>
                  </form>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

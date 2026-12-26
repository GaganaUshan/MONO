import crypto from "crypto";
import { Task, UserPreferences } from "@/types/mono";
import { getServerEnvStatus } from "./env";
import {
  fsDeleteDoc,
  fsListCollection,
  fsPatchFields,
  fsSetDoc,
  getAdminAccessToken,
} from "./firebase-admin";

export interface PushSubscriptionDoc extends Record<string, unknown> {
  token: string;
  userAgent: string;
  createdAt: string;
  updatedAt: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

function tokenDocId(token: string): string {
  return `dev_${crypto.createHash("sha256").update(token).digest("hex").slice(0, 20)}`;
}

export async function savePushSubscription(
  uid: string,
  token: string,
  userAgent: string
): Promise<void> {
  const id = tokenDocId(token);
  const now = new Date().toISOString();
  await fsSetDoc(`users/${uid}/push_subscriptions/${id}`, {
    token,
    userAgent: userAgent.slice(0, 180),
    createdAt: now,
    updatedAt: now,
  });
}

export async function removePushSubscription(
  uid: string,
  token: string
): Promise<void> {
  const id = tokenDocId(token);
  await fsDeleteDoc(`users/${uid}/push_subscriptions/${id}`);
}

export async function listUserPushSubscriptions(
  uid: string
): Promise<Array<PushSubscriptionDoc & { id: string }>> {
  return fsListCollection<PushSubscriptionDoc>(`users/${uid}/push_subscriptions`);
}

async function sendSingleFcmMessage(
  fcmToken: string,
  payload: PushPayload
): Promise<{ ok: boolean; unregistered: boolean; error?: string }> {
  const { projectId } = getServerEnvStatus();
  const accessToken = await getAdminAccessToken();

  const res = await fetch(
    `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: {
          token: fcmToken,
          data: {
            title: payload.title,
            body: payload.body,
            url: payload.url || "/overview",
            tag: payload.tag || "mono-reminder",
          },
          webpush: {
            headers: {
              Urgency: "high",
            },
          },
        },
      }),
    }
  );

  if (res.ok) return { ok: true, unregistered: false };

  const text = await res.text();
  const unregistered =
    res.status === 404 ||
    text.includes("UNREGISTERED") ||
    text.includes("NOT_FOUND") ||
    text.includes("registration-token-not-registered");

  return { ok: false, unregistered, error: text };
}

export async function sendPushToUser(
  uid: string,
  payload: PushPayload
): Promise<{ sent: number; removed: number }> {
  const subs = await listUserPushSubscriptions(uid);
  let sent = 0;
  let removed = 0;

  for (const sub of subs) {
    if (!sub.token) continue;
    const result = await sendSingleFcmMessage(sub.token, payload);
    if (result.ok) {
      sent++;
    } else if (result.unregistered) {
      await fsDeleteDoc(`users/${uid}/push_subscriptions/${sub.id}`);
      removed++;
    }
  }

  return { sent, removed };
}

function getLocalDateAndMinutes(timezone: string): {
  dateKey: string;
  minutesSinceMidnight: number;
} {
  const now = new Date();
  let tz = timezone || "UTC";
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);
  } catch {
    tz = "UTC";
  }

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value || "00";
  const dateKey = `${get("year")}-${get("month")}-${get("day")}`;
  const hour = Number(get("hour")) % 24;
  const minute = Number(get("minute"));
  return { dateKey, minutesSinceMidnight: hour * 60 + minute };
}

interface StoredUserDoc extends Record<string, unknown> {
  displayName?: string;
  timezone?: string;
  preferences?: Partial<UserPreferences>;
  lastDigestDate?: string;
  lastBillReminderDate?: string;
}

export async function dispatchNotifications(
  mode: "reminders" | "digest" | "all"
): Promise<{
  usersChecked: number;
  remindersSent: number;
  digestsSent: number;
  billRemindersSent: number;
}> {
  const users = await fsListCollection<StoredUserDoc>("users");
  let remindersSent = 0;
  let digestsSent = 0;
  let billRemindersSent = 0;

  for (const userDoc of users) {
    const uid = userDoc.id;
    const prefs = userDoc.preferences || {};
    const subs = await listUserPushSubscriptions(uid);
    if (subs.length === 0) continue;

    const tz = prefs.timezone || userDoc.timezone || "UTC";
    const { dateKey: today, minutesSinceMidnight } = getLocalDateAndMinutes(tz);

    const tasks = await fsListCollection<
      Task & Record<string, unknown> & { lastNotifiedFor?: string }
    >(`users/${uid}/tasks`);

    const openTasks = tasks.filter(
      (t) => t.status !== "completed" && !t.archived
    );

    if ((mode === "reminders" || mode === "all") && prefs.pushRemindersEnabled !== false) {
      for (const task of openTasks) {
        if (!task.dueDate || typeof task.reminderMinutes !== "number") {
          continue;
        }

        // Check if task occurs today (directly or via recurrence rule)
        let occursToday = task.dueDate === today;
        if (
          !occursToday &&
          task.recurrence &&
          task.recurrence !== "none" &&
          task.dueDate < today &&
          (!task.recurrenceUntil || today <= task.recurrenceUntil)
        ) {
          const [sy, sm, sd] = task.dueDate.split("-").map(Number);
          const [ty, tm, td] = today.split("-").map(Number);
          if (sy && sm && sd && ty && tm && td) {
            const startDt = new Date(sy, sm - 1, sd);
            const todayDt = new Date(ty, tm - 1, td);
            const diffDays = Math.round(
              (todayDt.getTime() - startDt.getTime()) / (24 * 60 * 60 * 1000)
            );
            if (diffDays > 0) {
              if (task.recurrence === "daily") occursToday = true;
              else if (task.recurrence === "weekly") {
                occursToday =
                  Array.isArray(task.recurrenceDays) &&
                  task.recurrenceDays.length > 0
                    ? task.recurrenceDays.includes(todayDt.getDay())
                    : diffDays % 7 === 0;
              } else if (task.recurrence === "monthly" && td === sd) {
                occursToday = true;
              } else if (task.recurrence === "yearly" && tm === sm && td === sd) {
                occursToday = true;
              }
            }
          }
        }
        if (!occursToday) continue;

        const override = task.recurrenceOverrides?.[today];
        if (override?.cancelled) continue;
        const effectiveTime =
          override?.time !== undefined ? override.time : task.scheduledTime;
        if (!effectiveTime) continue;

        const [hh, mm] = effectiveTime.split(":").map(Number);
        if (Number.isNaN(hh) || Number.isNaN(mm)) continue;

        const scheduledMin = hh * 60 + mm;
        const notifyAtMin = scheduledMin - task.reminderMinutes;
        const scheduleKey = `${today}@${effectiveTime}@${task.reminderMinutes}`;

        if (task.lastNotifiedFor === scheduleKey) continue;

        // Fire if within [notifyAtMin, scheduledMin + 15]
        if (
          minutesSinceMidnight >= notifyAtMin &&
          minutesSinceMidnight <= scheduledMin + 15
        ) {
          const leadLabel =
            task.reminderMinutes === 0
              ? "Starting now"
              : `In ${task.reminderMinutes} min (${effectiveTime})`;
          const res = await sendPushToUser(uid, {
            title: `MONO Reminder: ${override?.title || task.title}`,
            body: leadLabel,
            url: "/overview?view=tasks",
            tag: `task-${task.id}-${today}`,
          });
          if (res.sent > 0) {
            await fsPatchFields(`users/${uid}/tasks/${task.id}`, {
              lastNotifiedFor: scheduleKey,
            });
            remindersSent += res.sent;
          }
        }
      }

      // Morning Bill Due & Overdue Push Reminder (once per day after 8:00 AM local time)
      if (
        minutesSinceMidnight >= 8 * 60 &&
        userDoc.lastBillReminderDate !== today
      ) {
        const financeDocs = await fsListCollection<Record<string, unknown>>(
          `users/${uid}/finance_entries`
        );
        const unpaidExpenses = financeDocs.filter((f) => {
          const type = f.type === "income" ? "income" : "expense";
          const status = String(f.status || "");
          const date = typeof f.date === "string" ? f.date : "";
          return (
            type === "expense" &&
            (status === "to_be_paid" || status === "overdue") &&
            Boolean(date) &&
            date <= today
          );
        });

        if (unpaidExpenses.length > 0) {
          const currency = prefs.financeCurrency || "LKR";
          const dueTodayBills = unpaidExpenses.filter(
            (f) => String(f.date) === today
          );
          const overdueBills = unpaidExpenses.filter(
            (f) => String(f.date) < today
          );
          const totalAmount = unpaidExpenses.reduce(
            (sum, f) => sum + (Number(f.amount) || 0),
            0
          );
          const parts: string[] = [];
          if (dueTodayBills.length > 0) {
            parts.push(
              `${dueTodayBills.length} due today (${String(
                dueTodayBills[0].title || "Bill"
              )})`
            );
          }
          if (overdueBills.length > 0) {
            parts.push(`${overdueBills.length} overdue`);
          }
          const formattedTotal = `${currency} ${totalAmount.toLocaleString(
            "en-US",
            { maximumFractionDigits: 2 }
          )}`;
          const res = await sendPushToUser(uid, {
            title: `MONO Finance — ${unpaidExpenses.length} Bill${
              unpaidExpenses.length > 1 ? "s" : ""
            } to Pay`,
            body: `${parts.join(" · ")} — Total ${formattedTotal}`,
            url: "/overview?view=finance",
            tag: `mono-bills-${today}`,
          });
          if (res.sent > 0) {
            await fsPatchFields(`users/${uid}`, {
              lastBillReminderDate: today,
            });
            billRemindersSent += res.sent;
          }
        }
      }
    }

    if ((mode === "digest" || mode === "all") && prefs.dailyDigestEnabled !== false) {
      if (userDoc.lastDigestDate === today) continue;

      const dueToday = openTasks.filter((t) => t.dueDate === today);
      const overdue = openTasks.filter(
        (t) =>
          (t.dueDate && t.dueDate < today) ||
          (t.deadline && t.deadline < today)
      );

      if (dueToday.length > 0 || overdue.length > 0) {
        const criticalCount = dueToday.filter(
          (t) => t.priority === "critical" || t.priority === "high"
        ).length;
        const parts: string[] = [];
        if (dueToday.length > 0) {
          parts.push(
            `${dueToday.length} scheduled today${
              criticalCount ? ` (${criticalCount} high priority)` : ""
            }`
          );
        }
        if (overdue.length > 0) {
          parts.push(`${overdue.length} overdue`);
        }

        const res = await sendPushToUser(uid, {
          title: `Good morning, ${userDoc.displayName || "there"}`,
          body: parts.join(" · "),
          url: "/overview",
          tag: `digest-${today}`,
        });

        if (res.sent > 0) {
          await fsPatchFields(`users/${uid}`, { lastDigestDate: today });
          digestsSent += res.sent;
        }
      }
    }
  }

  return {
    usersChecked: users.length,
    remindersSent,
    digestsSent,
    billRemindersSent,
  };
}

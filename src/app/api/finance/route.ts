import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  fsCreateDoc,
  fsDeleteDoc,
  fsListCollection,
  fsPatchFields,
  verifyFirebaseIdToken,
} from "@/lib/server/firebase-admin";
import { FinanceEntry, FinanceStatus, FinanceType } from "@/types/mono";

const TYPE_ENUM = z.enum(["expense", "income"]);
const STATUS_ENUM = z.enum([
  "to_be_paid",
  "to_be_received",
  "paid",
  "received",
  "overdue",
  "cancelled",
]);
const RECURRING_ENUM = z.enum(["none", "daily", "weekly", "monthly", "yearly"]);

const createSchema = z.object({
  title: z.string().trim().min(1).max(160),
  type: TYPE_ENUM.default("expense"),
  amount: z.number().finite().min(0).max(1_000_000_000),
  category: z.string().trim().min(1).max(60).default("Other"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  status: STATUS_ENUM.optional(),
  notes: z.string().max(2000).default(""),
  recurring: RECURRING_ENUM.default("none"),
});

function expandRecurringDates(
  startDate: string,
  endDate: string | null | undefined,
  recurring: "none" | "daily" | "weekly" | "monthly" | "yearly",
  maxEntries = 31
): string[] {
  if (!endDate || recurring === "none" || endDate <= startDate) {
    return [startDate];
  }
  const [sy, sm, sd] = startDate.split("-").map(Number);
  const [ey, em, ed] = endDate.split("-").map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return [startDate];

  const pad = (n: number) => String(n).padStart(2, "0");
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const endDt = new Date(ey, em - 1, ed);
  const dates: string[] = [];
  let cursor = new Date(sy, sm - 1, sd);

  while (cursor <= endDt && dates.length < maxEntries) {
    dates.push(fmt(cursor));
    if (recurring === "daily") {
      cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1);
    } else if (recurring === "weekly") {
      cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 7);
    } else if (recurring === "monthly") {
      cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, sd);
    } else {
      cursor = new Date(cursor.getFullYear() + 1, cursor.getMonth(), sd);
    }
  }
  return dates.length > 0 ? dates : [startDate];
}

const patchSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(160).optional(),
  type: TYPE_ENUM.optional(),
  amount: z.number().finite().min(0).max(1_000_000_000).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: STATUS_ENUM.optional(),
  notes: z.string().max(2000).optional(),
  recurring: RECURRING_ENUM.optional(),
});

async function requireUid(req: NextRequest): Promise<string> {
  const { uid } = await verifyFirebaseIdToken(req.headers.get("authorization"));
  return uid;
}

const VALID_STATUSES: FinanceStatus[] = [
  "to_be_paid",
  "to_be_received",
  "paid",
  "received",
  "overdue",
  "cancelled",
];

export async function GET(req: NextRequest) {
  try {
    const uid = await requireUid(req);
    const docs = await fsListCollection<Record<string, unknown>>(
      `users/${uid}/finance_entries`
    );

    const entries: FinanceEntry[] = docs
      .map((d) => {
        const type: FinanceType = d.type === "income" ? "income" : "expense";
        const defaultStatus: FinanceStatus =
          type === "income" ? "received" : "paid";
        const rawStatus = String(d.status || "");
        const status: FinanceStatus = VALID_STATUSES.includes(
          rawStatus as FinanceStatus
        )
          ? (rawStatus as FinanceStatus)
          : defaultStatus;
        const rawRec = String(d.recurring || "none");
        const recurring = (["none", "daily", "weekly", "monthly", "yearly"].includes(
          rawRec
        )
          ? rawRec
          : "none") as "none" | "daily" | "weekly" | "monthly" | "yearly";

        return {
          id: d.id,
          title: typeof d.title === "string" ? d.title : "Untitled",
          type,
          amount: typeof d.amount === "number" ? d.amount : Number(d.amount) || 0,
          category: typeof d.category === "string" ? d.category : "Other",
          date:
            typeof d.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.date)
              ? d.date
              : new Date().toISOString().slice(0, 10),
          status,
          notes: typeof d.notes === "string" ? d.notes : "",
          recurring,
          createdAt: typeof d.createdAt === "string" ? d.createdAt : "",
          updatedAt: typeof d.updatedAt === "string" ? d.updatedAt : "",
        };
      })
      .sort((a, b) => {
        const byDate = b.date.localeCompare(a.date);
        if (byDate !== 0) return byDate;
        return (b.createdAt || "").localeCompare(a.createdAt || "");
      });

    return NextResponse.json({ entries });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to load finance entries.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("authentication") || msg === "Unauthorized" ? 401 : 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const uid = await requireUid(req);
    const body = createSchema.parse(await req.json());
    const now = new Date().toISOString();
    const status: FinanceStatus =
      body.status || (body.type === "income" ? "received" : "paid");

    const dates = expandRecurringDates(
      body.date,
      body.endDate,
      body.recurring,
      31
    );

    const created: FinanceEntry[] = [];
    for (const entryDate of dates) {
      const id = await fsCreateDoc(`users/${uid}/finance_entries`, {
        title: body.title,
        type: body.type,
        amount: body.amount,
        category: body.category,
        date: entryDate,
        status,
        notes: body.notes,
        recurring: body.recurring,
        createdAt: now,
        updatedAt: now,
      });
      created.push({
        id,
        title: body.title,
        type: body.type,
        amount: body.amount,
        category: body.category,
        date: entryDate,
        status,
        notes: body.notes,
        recurring: body.recurring,
        createdAt: now,
        updatedAt: now,
      });
    }

    return NextResponse.json({ entry: created[0], entries: created });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to create finance entry.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("authentication") || msg === "Unauthorized" ? 401 : 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const uid = await requireUid(req);
    const body = patchSchema.parse(await req.json());
    const now = new Date().toISOString();
    const fields: Record<string, unknown> = { updatedAt: now };
    if (body.title !== undefined) fields.title = body.title;
    if (body.type !== undefined) fields.type = body.type;
    if (body.amount !== undefined) fields.amount = body.amount;
    if (body.category !== undefined) fields.category = body.category;
    if (body.date !== undefined) fields.date = body.date;
    if (body.status !== undefined) fields.status = body.status;
    if (body.notes !== undefined) fields.notes = body.notes;
    if (body.recurring !== undefined) fields.recurring = body.recurring;

    await fsPatchFields(`users/${uid}/finance_entries/${body.id}`, fields);
    return NextResponse.json({ ok: true, updatedAt: now });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to update finance entry.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("authentication") || msg === "Unauthorized" ? 401 : 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const uid = await requireUid(req);
    const id = req.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { error: "Missing finance entry id." },
        { status: 400 }
      );
    }
    await fsDeleteDoc(`users/${uid}/finance_entries/${id}`);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to delete finance entry.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("authentication") || msg === "Unauthorized" ? 401 : 500 }
    );
  }
}

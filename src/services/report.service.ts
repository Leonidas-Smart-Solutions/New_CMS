import "server-only";
import type { Types } from "mongoose";
import type { SessionUser } from "@/lib/auth";
import { APP_TIMEZONE, parseDateRange } from "@/lib/dates";
import { badRequest, forbidden } from "@/lib/errors";
import type { Column, Table } from "@/lib/excel";
import { param, type SearchParams } from "@/lib/query";
import { Activity, Appointment, Client, FollowUp, Lead, User } from "@/models";
import { marketFilter, marketsFor, teamMemberIds, workersInAny } from "./scope";
import { CALL_OUTCOMES, NOT_CONNECTED_OUTCOMES } from "@/lib/constants";
import { roleDirectory, roleKeysWhere } from "./role.service";

/**
 * Every report is: a title, columns, rows (and an optional chart). The same result feeds the
 * report screen, the Excel export and the CSV export — one definition, three outputs.
 */
export type ReportResult = Table & {
  chart?: { type: "bar" | "line"; x: string; series: { key: string; label: string }[] };
  summary?: { label: string; value: string | number }[];
};

type Ctx = {
  range: { start: Date; end: Date };
  /** null = no restriction (admin, no filter). */
  owners: Types.ObjectId[] | null;
  source?: string;
  /** Domestic / international restriction for leads, clients, follow-ups and appointments ({} = both). */
  market: Record<string, unknown>;
  /** Same restriction on the people listed (those who work in the chosen market). */
  workers: Record<string, unknown>;
};

type ReportDef = { title: string; description: string; run: (ctx: Ctx) => Promise<Omit<ReportResult, "title">> };

const pct = (part: number, whole: number) => (whole ? part / whole : 0);
const inRange = (ctx: Ctx) => ({ $gte: ctx.range.start, $lte: ctx.range.end });
const owned = (field: string, ctx: Ctx) => (ctx.owners ? { [field]: { $in: ctx.owners } } : {});
const sourceFilter = (ctx: Ctx) => (ctx.source ? { source: ctx.source } : {});

/** Day buckets for short ranges, weeks up to ~6 months, then months. */
function periodFormat(ctx: Ctx, force?: "week" | "month") {
  const days = (ctx.range.end.getTime() - ctx.range.start.getTime()) / 86_400_000;
  const unit = force ?? (days <= 62 ? "day" : days <= 190 ? "week" : "month");
  return { day: "%Y-%m-%d", week: "%G-W%V", month: "%Y-%m" }[unit];
}
const period = (field: string, format: string) => ({ $dateToString: { format, date: `$${field}`, timezone: APP_TIMEZONE } });

/** Names for a list of user ids. */
async function userNames(ids: unknown[]) {
  const users = await User.find({ _id: { $in: ids } }).select("name").lean();
  return new Map(users.map((u) => [String(u._id), u.name]));
}

/** Group counts by a user field and return { userId → { key: n } }. */
async function countBy(model: typeof Lead | typeof Appointment | typeof FollowUp | typeof Activity, match: object, userField: string, key: unknown) {
  const rows = await (model as typeof Lead).aggregate<{ _id: { u: Types.ObjectId; k: string }; n: number }>([
    { $match: match },
    { $group: { _id: { u: `$${userField}`, k: key }, n: { $sum: 1 } } },
  ]);
  const out = new Map<string, Record<string, number>>();
  rows.forEach((r) => {
    const id = String(r._id.u);
    out.set(id, { ...(out.get(id) ?? {}), [String(r._id.k)]: r.n });
  });
  return out;
}

async function salesReport(ctx: Ctx, unit: "week" | "month") {
  const rows = await Client.aggregate<{ _id: string; conversions: number; value: number }>([
    { $match: { createdAt: inRange(ctx), ...ctx.market, ...owned("accountManager", ctx) } },
    { $group: { _id: period("createdAt", periodFormat(ctx, unit)), conversions: { $sum: 1 }, value: { $sum: { $ifNull: ["$contractValue", 0] } } } },
    { $sort: { _id: 1 } },
  ]);
  const total = rows.reduce((s, r) => s + r.value, 0);
  return {
    columns: [
      { key: "period", label: unit === "week" ? "Week" : "Month" },
      { key: "conversions", label: "Conversions", format: "number" },
      { key: "value", label: "Contract value", format: "currency" },
    ] as Column[],
    rows: rows.map((r) => ({ period: r._id, conversions: r.conversions, value: r.value })),
    chart: { type: "bar" as const, x: "period", series: [{ key: "value", label: "Contract value" }] },
    summary: [
      { label: "Conversions", value: rows.reduce((s, r) => s + r.conversions, 0) },
      { label: "Total value (₹)", value: total.toLocaleString("en-IN") },
    ],
  };
}

export const REPORTS: Record<string, ReportDef> = {
  "leads-generated": {
    title: "Total Leads Generated",
    description: "New leads created per period",
    async run(ctx) {
      const match = { isDeleted: false, createdAt: inRange(ctx), ...ctx.market, ...owned("createdBy", ctx), ...sourceFilter(ctx) };
      const [rows, bySource] = await Promise.all([
        Lead.aggregate<{ _id: string; n: number }>([{ $match: match }, { $group: { _id: period("createdAt", periodFormat(ctx)), n: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
        Lead.aggregate<{ _id: string; n: number }>([{ $match: match }, { $group: { _id: "$source", n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
      ]);
      return {
        columns: [{ key: "period", label: "Period" }, { key: "leads", label: "Leads", format: "number" }],
        rows: rows.map((r) => ({ period: r._id, leads: r.n })),
        chart: { type: "line", x: "period", series: [{ key: "leads", label: "Leads" }] },
        summary: [{ label: "Total", value: rows.reduce((s, r) => s + r.n, 0) }, ...bySource.slice(0, 5).map((s) => ({ label: s._id, value: s.n }))],
      };
    },
  },

  "leads-by-employee": {
    title: "Leads Assigned Employee-wise",
    description: "Leads assigned in the period and where they stand now",
    async run(ctx) {
      const counts = await countBy(Lead, { isDeleted: false, assignedAt: inRange(ctx), assignedTo: { $ne: null }, ...ctx.market, ...owned("assignedTo", ctx), ...sourceFilter(ctx) }, "assignedTo", "$status");
      const names = await userNames([...counts.keys()]);
      const rows = [...counts].map(([id, c]) => {
        const total = Object.values(c).reduce((s, n) => s + n, 0);
        const closed = (c.converted ?? 0) + (c.lost ?? 0);
        return { employee: names.get(id) ?? "—", assigned: total, open: total - closed, converted: c.converted ?? 0, lost: c.lost ?? 0 };
      });
      return {
        columns: [
          { key: "employee", label: "Employee" },
          { key: "assigned", label: "Assigned", format: "number" },
          { key: "open", label: "Open", format: "number" },
          { key: "converted", label: "Converted", format: "number" },
          { key: "lost", label: "Lost", format: "number" },
        ],
        rows: rows.sort((a, b) => b.assigned - a.assigned),
        chart: { type: "bar", x: "employee", series: [{ key: "open", label: "Open" }, { key: "converted", label: "Converted" }, { key: "lost", label: "Lost" }] },
      };
    },
  },

  "leads-contacted": {
    title: "Leads Contacted",
    description: "Leads moved to Contacted, by employee",
    async run(ctx) {
      const counts = await countBy(Activity, { type: "status_change", "meta.to": "contacted", occurredAt: inRange(ctx), ...owned("user", ctx) }, "user", "contacted");
      const names = await userNames([...counts.keys()]);
      const rows = [...counts].map(([id, c]) => ({ employee: names.get(id) ?? "—", contacted: c.contacted ?? 0 }));
      return {
        columns: [{ key: "employee", label: "Employee" }, { key: "contacted", label: "Leads contacted", format: "number" }],
        rows: rows.sort((a, b) => b.contacted - a.contacted),
        chart: { type: "bar", x: "employee", series: [{ key: "contacted", label: "Contacted" }] },
        summary: [{ label: "Total contacted", value: rows.reduce((s, r) => s + r.contacted, 0) }],
      };
    },
  },

  calls: {
    title: "Calls Made",
    description: "Calls logged per employee — connected vs not connected",
    async run(ctx) {
      const rows = await Activity.aggregate<{ _id: { u: Types.ObjectId; o: string | null }; n: number }>([
        { $match: { type: "call", occurredAt: inRange(ctx), ...owned("user", ctx) } },
        { $lookup: { from: "leads", localField: "lead", foreignField: "_id", as: "l", pipeline: [{ $project: { market: 1 } }] } },
        ...(Object.keys(ctx.market).length ? [{ $match: Object.fromEntries(Object.entries(ctx.market).map(([k, v]) => [`l.0.${k}`, v])) }] : []),
        { $group: { _id: { u: "$user", o: "$meta.outcome" }, n: { $sum: 1 } } },
      ]);
      const byUser = new Map<string, Record<string, number>>();
      rows.forEach((r) => {
        const id = String(r._id.u);
        const key = r._id.o ?? "unknown";
        byUser.set(id, { ...(byUser.get(id) ?? {}), [key]: (byUser.get(id)?.[key] ?? 0) + r.n });
      });
      const names = await userNames([...byUser.keys()]);
      const table = [...byUser].map(([id, c]) => {
        const total = Object.values(c).reduce((s, n) => s + n, 0);
        const notConnected = NOT_CONNECTED_OUTCOMES.reduce((s, o) => s + (c[o] ?? 0), 0);
        return {
          employee: names.get(id) ?? "—",
          total,
          connected: total - notConnected,
          notConnected,
          noAnswer: c.no_answer ?? 0,
          busy: c.busy ?? 0,
          switchedOff: c.switched_off ?? 0,
          wrongNumber: c.wrong_number ?? 0,
          rate: pct(total - notConnected, total),
        };
      });
      const total = table.reduce((s, r) => s + r.total, 0);
      const connected = table.reduce((s, r) => s + r.connected, 0);
      return {
        columns: [
          { key: "employee", label: "Employee" },
          { key: "total", label: "Calls", format: "number" },
          { key: "connected", label: "Connected", format: "number" },
          { key: "notConnected", label: "Not connected", format: "number" },
          { key: "noAnswer", label: CALL_OUTCOMES.label("no_answer").replace("Not connected – ", ""), format: "number" },
          { key: "busy", label: "Busy", format: "number" },
          { key: "switchedOff", label: "Switched off", format: "number" },
          { key: "wrongNumber", label: "Wrong number", format: "number" },
          { key: "rate", label: "Connect rate", format: "percent" },
        ],
        rows: table.sort((a, b) => b.total - a.total),
        chart: { type: "bar", x: "employee", series: [{ key: "connected", label: "Connected" }, { key: "notConnected", label: "Not connected" }] },
        summary: [
          { label: "Calls", value: total },
          { label: "Connected", value: connected },
          { label: "Connect rate", value: `${(pct(connected, total) * 100).toFixed(1)}%` },
        ],
      };
    },
  },

  "appointments-booked": {
    title: "Appointments Booked",
    description: "Appointments booked per employee (usually telecallers)",
    async run(ctx) {
      const counts = await countBy(Appointment, { createdAt: inRange(ctx), ...ctx.market, ...owned("bookedBy", ctx) }, "bookedBy", "$status");
      const names = await userNames([...counts.keys()]);
      const rows = [...counts].map(([id, c]) => {
        const booked = Object.values(c).reduce((s, n) => s + n, 0);
        return { employee: names.get(id) ?? "—", booked, completed: c.completed ?? 0, noShow: c.no_show ?? 0, cancelled: c.cancelled ?? 0, showRate: pct(c.completed ?? 0, (c.completed ?? 0) + (c.no_show ?? 0)) };
      });
      return {
        columns: [
          { key: "employee", label: "Booked by" },
          { key: "booked", label: "Booked", format: "number" },
          { key: "completed", label: "Completed", format: "number" },
          { key: "noShow", label: "No show", format: "number" },
          { key: "cancelled", label: "Cancelled", format: "number" },
          { key: "showRate", label: "Show rate", format: "percent" },
        ],
        rows: rows.sort((a, b) => b.booked - a.booked),
        chart: { type: "bar", x: "employee", series: [{ key: "booked", label: "Booked" }] },
        summary: [{ label: "Total booked", value: rows.reduce((s, r) => s + r.booked, 0) }],
      };
    },
  },

  "appointments-completed": {
    title: "Appointments Completed",
    description: "Meeting outcomes per BDR",
    async run(ctx) {
      const counts = await countBy(Appointment, { scheduledAt: inRange(ctx), ...ctx.market, ...owned("assignedBdr", ctx) }, "assignedBdr", "$status");
      const names = await userNames([...counts.keys()]);
      const rows = [...counts].map(([id, c]) => ({
        employee: names.get(id) ?? "—",
        total: Object.values(c).reduce((s, n) => s + n, 0),
        completed: c.completed ?? 0,
        cancelled: c.cancelled ?? 0,
        noShow: c.no_show ?? 0,
        showRate: pct(c.completed ?? 0, (c.completed ?? 0) + (c.no_show ?? 0)),
      }));
      return {
        columns: [
          { key: "employee", label: "BDR" },
          { key: "total", label: "Scheduled", format: "number" },
          { key: "completed", label: "Completed", format: "number" },
          { key: "cancelled", label: "Cancelled", format: "number" },
          { key: "noShow", label: "No show", format: "number" },
          { key: "showRate", label: "Show rate", format: "percent" },
        ],
        rows: rows.sort((a, b) => b.completed - a.completed),
        chart: { type: "bar", x: "employee", series: [{ key: "completed", label: "Completed" }, { key: "noShow", label: "No show" }, { key: "cancelled", label: "Cancelled" }] },
      };
    },
  },

  "conversion-rate": {
    title: "Lead Conversion Rate",
    description: "Converted ÷ leads assigned in the period, by employee",
    async run(ctx) {
      const counts = await countBy(Lead, { isDeleted: false, assignedAt: inRange(ctx), assignedTo: { $ne: null }, ...ctx.market, ...owned("assignedTo", ctx), ...sourceFilter(ctx) }, "assignedTo", "$status");
      const names = await userNames([...counts.keys()]);
      const rows = [...counts].map(([id, c]) => {
        const leads = Object.values(c).reduce((s, n) => s + n, 0);
        return { employee: names.get(id) ?? "—", leads, converted: c.converted ?? 0, rate: pct(c.converted ?? 0, leads) };
      });
      const leads = rows.reduce((s, r) => s + r.leads, 0);
      const converted = rows.reduce((s, r) => s + r.converted, 0);
      return {
        columns: [
          { key: "employee", label: "Employee" },
          { key: "leads", label: "Leads", format: "number" },
          { key: "converted", label: "Converted", format: "number" },
          { key: "rate", label: "Conversion rate", format: "percent" },
        ],
        rows: rows.sort((a, b) => b.rate - a.rate),
        chart: { type: "bar", x: "employee", series: [{ key: "converted", label: "Converted" }] },
        summary: [{ label: "Overall rate", value: `${(pct(converted, leads) * 100).toFixed(1)}%` }, { label: "Converted", value: converted }],
      };
    },
  },

  "lost-leads": {
    title: "Lost Leads",
    description: "Lost leads by reason",
    async run(ctx) {
      const rows = await Lead.aggregate<{ _id: string; n: number }>([
        { $match: { isDeleted: false, status: "lost", updatedAt: inRange(ctx), ...ctx.market, ...owned("assignedTo", ctx), ...sourceFilter(ctx) } },
        { $group: { _id: { $ifNull: ["$lostReason", "Not given"] }, n: { $sum: 1 } } },
        { $sort: { n: -1 } },
      ]);
      const total = rows.reduce((s, r) => s + r.n, 0);
      return {
        columns: [{ key: "reason", label: "Reason" }, { key: "count", label: "Leads", format: "number" }, { key: "share", label: "Share", format: "percent" }],
        rows: rows.map((r) => ({ reason: r._id, count: r.n, share: pct(r.n, total) })),
        chart: { type: "bar", x: "reason", series: [{ key: "count", label: "Leads" }] },
        summary: [{ label: "Total lost", value: total }],
      };
    },
  },

  "pending-followups": {
    title: "Pending Follow-ups",
    description: "Open follow-ups per employee, with overdue ageing (as of now)",
    async run(ctx) {
      const now = Date.now();
      const bucket = {
        $switch: {
          branches: [
            { case: { $gte: ["$dueAt", new Date(now)] }, then: "upcoming" },
            { case: { $gte: ["$dueAt", new Date(now - 86_400_000)] }, then: "d0_1" },
            { case: { $gte: ["$dueAt", new Date(now - 3 * 86_400_000)] }, then: "d2_3" },
            { case: { $gte: ["$dueAt", new Date(now - 7 * 86_400_000)] }, then: "d4_7" },
          ],
          default: "d7plus",
        },
      };
      const counts = await countBy(FollowUp, { status: { $in: ["pending", "missed"] }, ...ctx.market, ...owned("assignedTo", ctx) }, "assignedTo", bucket);
      const names = await userNames([...counts.keys()]);
      const rows = [...counts].map(([id, c]) => {
        const overdue = (c.d0_1 ?? 0) + (c.d2_3 ?? 0) + (c.d4_7 ?? 0) + (c.d7plus ?? 0);
        return { employee: names.get(id) ?? "—", upcoming: c.upcoming ?? 0, overdue, d0_1: c.d0_1 ?? 0, d2_3: c.d2_3 ?? 0, d4_7: c.d4_7 ?? 0, d7plus: c.d7plus ?? 0 };
      });
      return {
        columns: [
          { key: "employee", label: "Employee" },
          { key: "upcoming", label: "Upcoming", format: "number" },
          { key: "overdue", label: "Overdue", format: "number" },
          { key: "d0_1", label: "Overdue 0–1 d", format: "number" },
          { key: "d2_3", label: "2–3 d", format: "number" },
          { key: "d4_7", label: "4–7 d", format: "number" },
          { key: "d7plus", label: "7+ d", format: "number" },
        ],
        rows: rows.sort((a, b) => b.overdue - a.overdue),
        chart: { type: "bar", x: "employee", series: [{ key: "upcoming", label: "Upcoming" }, { key: "overdue", label: "Overdue" }] },
      };
    },
  },

  "employee-performance": {
    title: "Employee Performance",
    description: "Activity and results per employee",
    async run(ctx) {
      const range = inRange(ctx);
      // Front-line sales people: roles that work leads but see only their own records (BDR, Telecaller, custom ones).
      const roles = await roleDirectory();
      const salesRoles = await roleKeysWhere((r) => r.scope === "own" && r.permissions.includes("leads.view"));
      const users = await User.find({ isActive: true, role: { $in: salesRoles }, ...ctx.workers, ...(ctx.owners ? { _id: { $in: ctx.owners } } : {}) })
        .select("name role")
        .sort({ name: 1 })
        .lean();
      const ids = users.map((u) => u._id);
      const [created, assigned, calls, booked, held, followUps, conversions] = await Promise.all([
        countBy(Lead, { isDeleted: false, createdBy: { $in: ids }, createdAt: range, ...ctx.market }, "createdBy", "n"),
        countBy(Lead, { isDeleted: false, assignedTo: { $in: ids }, assignedAt: range, ...ctx.market }, "assignedTo", "n"),
        countBy(Activity, { user: { $in: ids }, type: { $in: ["call", "email", "meeting"] }, occurredAt: range }, "user", "n"),
        countBy(Appointment, { bookedBy: { $in: ids }, createdAt: range, ...ctx.market }, "bookedBy", "n"),
        countBy(Appointment, { assignedBdr: { $in: ids }, status: "completed", scheduledAt: range, ...ctx.market }, "assignedBdr", "n"),
        countBy(FollowUp, { assignedTo: { $in: ids }, dueAt: range, status: { $in: ["completed", "missed"] }, ...ctx.market }, "assignedTo", "$status"),
        Lead.aggregate<{ _id: Types.ObjectId; n: number; value: number }>([
          { $match: { assignedTo: { $in: ids }, status: "converted", convertedAt: range, ...ctx.market } },
          { $group: { _id: "$assignedTo", n: { $sum: 1 }, value: { $sum: { $ifNull: ["$dealValue", 0] } } } },
        ]),
      ]);
      const conv = new Map(conversions.map((c) => [String(c._id), c]));
      const n = (m: Map<string, Record<string, number>>, id: string, k = "n") => m.get(id)?.[k] ?? 0;
      const rows = users.map((u) => {
        const id = String(u._id);
        return {
          employee: u.name,
          role: roles.label(u.role),
          created: n(created, id),
          assigned: n(assigned, id),
          interactions: n(calls, id),
          booked: n(booked, id),
          held: n(held, id),
          followUpsDone: n(followUps, id, "completed"),
          followUpsMissed: n(followUps, id, "missed"),
          converted: conv.get(id)?.n ?? 0,
          dealValue: conv.get(id)?.value ?? 0,
        };
      });
      return {
        columns: [
          { key: "employee", label: "Employee" },
          { key: "role", label: "Role" },
          { key: "created", label: "Leads added", format: "number" },
          { key: "assigned", label: "Leads assigned", format: "number" },
          { key: "interactions", label: "Calls/emails/meetings", format: "number" },
          { key: "booked", label: "Appts booked", format: "number" },
          { key: "held", label: "Meetings held", format: "number" },
          { key: "followUpsDone", label: "Follow-ups done", format: "number" },
          { key: "followUpsMissed", label: "Follow-ups missed", format: "number" },
          { key: "converted", label: "Converted", format: "number" },
          { key: "dealValue", label: "Deal value", format: "currency" },
        ],
        rows,
        chart: { type: "bar", x: "employee", series: [{ key: "converted", label: "Converted" }, { key: "booked", label: "Appts booked" }] },
      };
    },
  },

  "sales-weekly": { title: "Weekly Sales", description: "Conversions and contract value per week", run: (ctx) => salesReport(ctx, "week") },
  "sales-monthly": { title: "Monthly Sales", description: "Conversions and contract value per month", run: (ctx) => salesReport(ctx, "month") },
};

export const REPORT_LIST = Object.entries(REPORTS).map(([key, r]) => ({ key, title: r.title, description: r.description }));

/** Resolves who the report covers: by data scope: all → everyone (or a chosen team/employee); team → own team; own → only themselves. */
async function resolveOwners(user: SessionUser, params: SearchParams) {
  const employee = param(params, "employee");
  const team = param(params, "team");
  if (user.scope === "own") return [user._id];
  if (user.scope === "team") {
    const members = await teamMemberIds(user.team);
    if (employee) {
      if (!members.some((m) => String(m) === employee)) throw forbidden("That employee is not in your team");
      return members.filter((m) => String(m) === employee);
    }
    return members;
  }
  if (employee) return (await User.find({ _id: employee }).distinct("_id")) as Types.ObjectId[];
  if (team) return User.find({ team }).distinct("_id") as Promise<Types.ObjectId[]>;
  return null;
}

export async function runReport(user: SessionUser, key: string, params: SearchParams): Promise<ReportResult & { from: string; to: string }> {
  const def = REPORTS[key];
  if (!def) throw badRequest("Unknown report");
  const range = parseDateRange(param(params, "from"), param(params, "to"));
  const markets = marketsFor(user, param(params, "market"));
  const result = await def.run({
    range,
    owners: await resolveOwners(user, params),
    source: param(params, "source"),
    market: marketFilter(markets),
    workers: workersInAny(markets),
  });
  return { title: def.title, ...result, from: range.from, to: range.to };
}

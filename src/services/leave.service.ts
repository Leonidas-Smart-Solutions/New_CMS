import "server-only";
import { z } from "zod";
import type { Types } from "mongoose";
import type { SessionUser } from "@/lib/auth";
import { DEFAULT_LEAVE_TYPES, LEAVE_ACCRUALS, LEAVE_STATUSES, TONES, calendarOf, type LeaveStatus, type Market, type Role, type Tone } from "@/lib/constants";
import { badRequest, conflict, forbidden, notFound } from "@/lib/errors";
import type { Table } from "@/lib/excel";
import { addDays, formatDay, formatMonthKey, toDateInput, weekdayOf } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { roleDirectory, roleKeysWith, roleKeysWhere } from "./role.service";
import { serialize } from "@/lib/serialize";
import { pageOptions, type Paginated, type SearchParams } from "@/lib/query";
import { dayString, optionalText, parse, requiredText, objectId } from "@/lib/validation";
import { Attendance, LeaveAdjustment, LeaveRequest, LeaveType, Setting, Team, User, nextCode } from "@/models";
import { audit, diff } from "./audit.service";
import { notify } from "./notification.service";
import { assertPersonInScope, peopleInScope, workersIn } from "./scope";
import { getWorkCalendar, type WorkCalendar } from "./attendance-config.service";

// ---------------------------------------------------------------- Leave types (the policy HR/Admin configure)

export type LeaveTypeRow = {
  _id: string;
  key: string;
  code: string;
  name: string;
  description?: string;
  tone: Tone;
  paid: boolean;
  quota: number | null;
  accrual: "yearly" | "monthly";
  carryForwardMax: number;
  allowHalfDay: boolean;
  minNoticeDays: number;
  backdateDays: number;
  maxConsecutiveDays: number;
  includeOffDays: boolean;
  active: boolean;
  order: number;
};

/** Creates the starting types (SL, EL, LWP) on first use, keeping quotas from the earlier simple policy. */
async function ensureDefaultTypes() {
  if (await LeaveType.exists({})) return;
  const old = (await Setting.findOne({ key: "leave_policy" }).lean())?.values as Record<string, number> | undefined;
  await LeaveType.insertMany(
    DEFAULT_LEAVE_TYPES.map((t, order) => ({ ...t, quota: t.quota == null ? null : old?.[t.key] ?? t.quota, order })),
    { ordered: false },
  ).catch((e) => {
    if ((e as { code?: number }).code !== 11000) throw e; // another request created them first
  });
}

/** All leave types in display order (`activeOnly` for apply forms and balances). */
export async function listLeaveTypes(activeOnly = false): Promise<LeaveTypeRow[]> {
  await ensureDefaultTypes();
  const rows = await LeaveType.find(activeOnly ? { active: true } : {}).sort({ order: 1, createdAt: 1 }).lean();
  return serialize(rows) as unknown as LeaveTypeRow[];
}

const typeLabel = (types: LeaveTypeRow[], key: string) => types.find((t) => t.key === key)?.code ?? key.toUpperCase();

const bool = z.preprocess((v) => v === true || v === "true" || v === "on", z.boolean());
const whole = (label: string, max = 365) =>
  z.coerce.number({ error: `Enter ${label}` }).int(`Use a whole number`).min(0, "Must be zero or more").max(max, `Must be ${max} or less`);

const typeSchema = z
  .object({
    code: z.string({ error: "Code is required" }).trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,5}$/, "2–6 letters/numbers, e.g. CL"),
    name: requiredText("Name", 60),
    description: optionalText(300),
    tone: z.enum(TONES).default("blue"),
    paid: bool.default(true),
    unlimited: bool.default(false),
    quota: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number({ error: "Enter days per year" }).min(0, "Must be zero or more").max(365, "Must be 365 or less").optional()),
    accrual: z.enum(LEAVE_ACCRUALS.values).default("yearly"),
    carryForwardMax: whole("carry forward days").default(0),
    allowHalfDay: bool.default(true),
    minNoticeDays: whole("notice days").default(0),
    backdateDays: whole("backdate days").default(0),
    maxConsecutiveDays: whole("maximum days").default(0),
    includeOffDays: bool.default(false),
    active: bool.default(true),
  })
  .refine((v) => v.unlimited || v.quota != null, { path: ["quota"], message: "Enter days per year, or tick Unlimited" })
  .transform(({ unlimited, quota, ...rest }) => ({
    ...rest,
    quota: unlimited ? null : quota!,
    // Unlimited types have nothing to accrue or carry.
    ...(unlimited ? { accrual: "yearly" as const, carryForwardMax: 0 } : {}),
  }));

/** HR/Admin adds a leave type, or edits one (`id`). The key is fixed at creation so history stays linked. */
/** The leave policy is shared by both markets, so only someone who works on both can change it. */
function assertBothMarkets(actor: SessionUser) {
  if (actor.markets.length < 2) throw forbidden("The leave policy applies to both markets — ask an admin who works on both to change it");
}

export async function saveLeaveType(actor: SessionUser, id: string | null, body: unknown) {
  assertBothMarkets(actor);
  await ensureDefaultTypes();
  const input = parse(typeSchema, body);
  const clash = await LeaveType.findOne({ code: input.code, ...(id ? { _id: { $ne: id } } : {}) }).lean();
  if (clash) throw conflict(`Code ${input.code} is already used by ${clash.name}`, { code: "Already used" });

  if (id) {
    const before = await LeaveType.findById(id).lean();
    if (!before) throw notFound("Leave type");
    if (!input.active && (await LeaveType.countDocuments({ active: true, _id: { $ne: id } })) === 0) {
      throw badRequest("Keep at least one active leave type");
    }
    await LeaveType.updateOne({ _id: id }, { $set: input });
    await audit({ user: actor._id, action: "update", entity: "leave_type", entityId: before._id, entityCode: input.code, changes: diff(before as Record<string, unknown>, input) });
    return { _id: id };
  }

  let key = input.code.toLowerCase();
  for (let n = 2; await LeaveType.exists({ key }); n++) key = `${input.code.toLowerCase()}${n}`;
  const order = (await LeaveType.countDocuments()) + 1;
  const created = await LeaveType.create({ ...input, key, order });
  await audit({ user: actor._id, action: "create", entity: "leave_type", entityId: created._id, entityCode: input.code, changes: input });
  return { _id: String(created._id) };
}

/** Removes a type that was never used; used types can only be deactivated (keeps history intact). */
export async function deleteLeaveType(actor: SessionUser, id: string) {
  assertBothMarkets(actor);
  const type = await LeaveType.findById(id);
  if (!type) throw notFound("Leave type");
  if (await LeaveRequest.exists({ type: type.key })) throw conflict(`${type.code} has leave history — deactivate it instead`);
  if ((await LeaveType.countDocuments({ active: true, _id: { $ne: id } })) === 0) throw badRequest("Keep at least one active leave type");
  await type.deleteOne();
  await LeaveAdjustment.deleteMany({ type: type.key });
  await audit({ user: actor._id, action: "delete", entity: "leave_type", entityId: type._id, entityCode: type.code });
}

/** One-line summary of a type's rules, for tables and help text. */
export function describeRules(t: LeaveTypeRow) {
  const parts = [
    t.paid ? "Paid" : "Unpaid",
    t.quota == null ? "no limit" : `${t.quota} days/year${t.accrual === "monthly" ? " (earned monthly)" : ""}`,
  ];
  if (t.carryForwardMax) parts.push(`carry forward up to ${t.carryForwardMax}`);
  if (t.minNoticeDays) parts.push(`${t.minNoticeDays} days notice`);
  if (t.maxConsecutiveDays) parts.push(`max ${t.maxConsecutiveDays} days at a time`);
  if (!t.allowHalfDay) parts.push("no half days");
  if (t.includeOffDays) parts.push("weekends/holidays counted");
  return parts.join(" · ");
}

// ---------------------------------------------------------------- Helpers

/** Every calendar day from → to (inclusive). */
function daysBetween(from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to; d = toDateInput(addDays(new Date(`${d}T12:00:00Z`), 1))) out.push(d);
  return out;
}

/** Days that count against leave: weekly offs and company holidays are skipped. */
export const workingDays = (from: string, to: string, cal: WorkCalendar) =>
  daysBetween(from, to).filter((d) => !cal.holidays.has(d) && !cal.weeklyOff.includes(weekdayOf(d)));

/** Days a request charges under a type's rules. */
const chargedDays = (type: LeaveTypeRow, from: string, to: string, cal: WorkCalendar) =>
  type.includeOffDays ? daysBetween(from, to) : workingDays(from, to, cal);

/** The employee's reporting manager = their team's manager (if active and not themselves). */
async function reportingManager(userId: Types.ObjectId | string): Promise<Types.ObjectId | null> {
  const user = await User.findById(userId).select("team").lean();
  if (!user?.team) return null;
  const team = await Team.findById(user.team).select("manager").lean();
  if (!team?.manager || String(team.manager) === String(userId)) return null;
  return (await User.exists({ _id: team.manager, isActive: true })) ? team.manager : null;
}

/**
 * Leave managers (HR) handle approvals for anyone without a reporting manager. If there is no other
 * HR — e.g. HR's own leave — it goes to those who may also change their own records (Admins).
 */
async function hrApprovers(applicant: Types.ObjectId, market: Market) {
  // HR of the applicant's market (people who work on it, incl. "Both").
  const others = { isActive: true, _id: { $ne: applicant }, ...workersIn(market) };
  const hrRoles = await roleKeysWhere((r) => r.permissions.includes("leave.manage") && !r.permissions.includes("people.editSelf"));
  const hr = await User.find({ ...others, role: { $in: hrRoles } }).distinct("_id");
  return hr.length ? hr : User.find({ ...others, role: { $in: await roleKeysWith("leave.manage") } }).distinct("_id");
}

const half = (n: number) => Math.floor(n * 2) / 2;

// ---------------------------------------------------------------- Balances

export type Balance = {
  type: string;
  code: string;
  name: string;
  tone: Tone;
  paid: boolean;
  /** Earned so far this year (full quota, or quota ÷ 12 per month for monthly accrual). null = no limit. */
  entitled: number | null;
  carriedForward: number;
  adjusted: number;
  used: number;
  pending: number;
  available: number | null;
};

/** Quota earned in `year` as of today (monthly accrual counts months started so far). */
function accrued(type: LeaveTypeRow, year: number) {
  if (type.quota == null) return null;
  if (type.accrual === "yearly") return type.quota;
  const now = toDateInput();
  const thisYear = Number(now.slice(0, 4));
  const months = year < thisYear ? 12 : year > thisYear ? 0 : Number(now.slice(5, 7));
  return half((type.quota * months) / 12);
}

/**
 * Balance per active leave type for one employee and year.
 * available = earned + carried forward from last year (up to the type's cap) + HR adjustments − approved days.
 */
export async function getBalances(userId: Types.ObjectId | string, year: number, types?: LeaveTypeRow[]): Promise<Balance[]> {
  const list = types ?? (await listLeaveTypes(true));
  const [requests, adjustments, employee] = await Promise.all([
    LeaveRequest.find({ user: userId, status: { $in: ["approved", "pending"] }, from: { $gte: `${year - 1}-01-01`, $lte: `${year}-12-31` } })
      .select("type days status from")
      .lean(),
    LeaveAdjustment.find({ user: userId, year: { $in: [year - 1, year] } }).select("type days year").lean(),
    User.findById(userId).select("createdAt").lean(),
  ]);
  // Only people who were employed last year have anything to carry forward.
  const employedLastYear = !!employee?.createdAt && toDateInput(employee.createdAt) < `${year}-01-01`;
  const sumReq = (type: string, y: number, status: LeaveStatus) =>
    requests.filter((r) => r.type === type && r.status === status && r.from.startsWith(String(y))).reduce((t, r) => t + r.days, 0);
  const sumAdj = (type: string, y: number) => adjustments.filter((a) => a.type === type && a.year === y).reduce((t, a) => t + a.days, 0);

  return list.map((t) => {
    const entitled = accrued(t, year);
    const used = sumReq(t.key, year, "approved");
    const adjusted = sumAdj(t.key, year);
    let carriedForward = 0;
    if (entitled != null && t.carryForwardMax > 0 && employedLastYear) {
      const lastYearLeft = (t.quota ?? 0) + sumAdj(t.key, year - 1) - sumReq(t.key, year - 1, "approved");
      carriedForward = Math.min(t.carryForwardMax, Math.max(0, lastYearLeft));
    }
    return {
      type: t.key,
      code: t.code,
      name: t.name,
      tone: t.tone,
      paid: t.paid,
      entitled,
      carriedForward,
      adjusted,
      used,
      pending: sumReq(t.key, year, "pending"),
      available: entitled == null ? null : entitled + carriedForward + adjusted - used,
    };
  });
}

// ---------------------------------------------------------------- Apply / cancel

const daySchema = (label: string) => dayString(label);

const applySchema = z
  .object({
    type: z.string({ error: "Choose a leave type" }).min(1, "Choose a leave type"),
    from: daySchema("Start date"),
    to: daySchema("End date"),
    halfDay: bool.default(false),
    reason: requiredText("Reason", 1000),
  })
  .refine((v) => v.to >= v.from, { path: ["to"], message: "End date can't be before the start date" })
  .refine((v) => v.from.slice(0, 4) === v.to.slice(0, 4), { path: ["to"], message: "Split leave that crosses the new year into two requests" })
  .refine((v) => !v.halfDay || v.from === v.to, { path: ["halfDay"], message: "Half day is only for a single date" });

/** Employee applies for leave → checked against the type's rules → reporting manager (or HR) is notified. */
export async function applyLeave(user: SessionUser, body: unknown) {
  const input = parse(applySchema, body);
  const types = await listLeaveTypes(true);
  const type = types.find((t) => t.key === input.type);
  if (!type) throw badRequest("Choose an active leave type", { type: "Not available" });

  const today = toDateInput();
  const backLimit = toDateInput(addDays(new Date(), -type.backdateDays));
  if (input.from < backLimit) {
    throw badRequest(type.backdateDays ? `${type.code} can be applied at most ${type.backdateDays} days back — ask HR to record older leave` : `${type.code} can't be applied for past dates`, { from: "Too far back" });
  }
  if (input.from >= today && type.minNoticeDays > 0 && input.from < toDateInput(addDays(new Date(), type.minNoticeDays))) {
    throw badRequest(`${type.code} needs at least ${type.minNoticeDays} days notice`, { from: "Too soon" });
  }
  if (input.to > toDateInput(addDays(new Date(), 365))) throw badRequest("Choose dates within the next 12 months", { to: "Too far ahead" });
  if (input.halfDay && !type.allowHalfDay) throw badRequest(`${type.code} can't be taken as a half day`, { halfDay: "Not allowed" });

  const cal = await getWorkCalendar(input.from, input.to, user.calendar);
  const charged = chargedDays(type, input.from, input.to, cal);
  if (!charged.length) throw badRequest("Those dates are all weekly offs or holidays — no leave needed", { from: "No working days" });
  const days = input.halfDay ? 0.5 : charged.length;
  if (type.maxConsecutiveDays && days > type.maxConsecutiveDays) {
    throw badRequest(`${type.code} allows at most ${type.maxConsecutiveDays} days in one request`, { to: "Too long" });
  }

  const overlap = await LeaveRequest.findOne({ user: user._id, status: { $in: ["pending", "approved"] }, from: { $lte: input.to }, to: { $gte: input.from } }).lean();
  if (overlap) throw conflict(`You already have a ${overlap.status} leave ${overlap.leaveCode} from ${formatDay(overlap.from)} to ${formatDay(overlap.to)}`);

  if (type.quota != null) {
    const balance = (await getBalances(user._id, Number(input.from.slice(0, 4)), types)).find((b) => b.type === type.key)!;
    const free = (balance.available ?? 0) - balance.pending;
    if (days > free) {
      const unpaid = types.find((t) => !t.paid && t.quota == null);
      throw badRequest(
        `Not enough ${type.code} balance: ${free} day${free === 1 ? "" : "s"} free (including pending requests).${unpaid ? ` Apply for ${unpaid.code} instead, or ask HR.` : " Ask HR."}`,
        { type: "Insufficient balance" },
      );
    }
  }

  const approver = await reportingManager(user._id);
  const leave = await LeaveRequest.create({ ...input, days, paid: type.paid, user: user._id, approver: approver ?? undefined, leaveCode: await nextCode("leave", "LV") });
  await audit({ user: user._id, action: "create", entity: "leave", entityId: leave._id, entityCode: leave.leaveCode, changes: { type: type.code, from: input.from, to: input.to, days } });
  await notify(approver ? [approver] : await hrApprovers(user._id, user.calendar), {
    type: "leave_requested",
    title: `Leave request: ${user.name}`,
    message: `${type.code} · ${formatDay(input.from)}${input.to !== input.from ? ` → ${formatDay(input.to)}` : ""} · ${days} day${days === 1 ? "" : "s"}: ${input.reason}`,
    link: "/leaves?tab=approvals",
  });
  return { _id: String(leave._id), message: `${leave.leaveCode} submitted for approval` };
}

/** Pending → cancelled by the employee. HR/Admin can also revoke an approved leave (attendance is reverted). */
export async function cancelLeave(user: SessionUser, id: string, body: unknown) {
  const { comment } = parse(z.object({ comment: optionalText(500) }), body);
  const leave = await LeaveRequest.findById(id);
  if (!leave) throw notFound("Leave request");
  const own = String(leave.user) === user.id;
  const hr = can(user, "leave.manage") && (can(user, "people.editSelf") || !own) && (await inHrScope(user, leave.user));

  if (leave.status === "pending" && !(own || hr)) throw notFound("Leave request");
  if (leave.status === "approved" && !hr) throw forbidden("Ask HR to cancel an approved leave");
  if (!["pending", "approved"].includes(leave.status)) throw badRequest("This leave is already closed");

  const wasApproved = leave.status === "approved";
  leave.set({ status: "cancelled", comment: comment ?? leave.comment, decidedBy: user._id, decidedAt: new Date() });
  await leave.save();
  if (wasApproved) await Attendance.deleteMany({ leave: leave._id, source: "leave" });
  await audit({ user: user._id, action: "update", entity: "leave", entityId: leave._id, entityCode: leave.leaveCode, changes: { status: "cancelled", wasApproved } });
  if (!own) {
    await notify([leave.user], {
      type: "leave_decided",
      title: `Leave cancelled: ${leave.leaveCode}`,
      message: `${user.name} cancelled your leave from ${formatDay(leave.from)}${comment ? `: ${comment}` : ""}`,
      link: "/leaves",
    });
  }
}

// ---------------------------------------------------------------- Approve / reject

/** Is the employee under this HR person's market(s)? (Domestic HR doesn't handle international staff.) */
async function inHrScope(actor: SessionUser, userId: Types.ObjectId | string) {
  const ids = await peopleInScope(actor, "leave.manage");
  return !ids || ids.some((id) => String(id) === String(userId));
}

/**
 * Who may decide: the reporting manager it was sent to, or a leave manager (HR) of the employee's market —
 * never for their own leave unless they may edit their own records (Admin).
 */
async function mayDecide(actor: SessionUser, leave: { user: Types.ObjectId; approver?: Types.ObjectId | null }) {
  const own = String(leave.user) === actor.id;
  if (can(actor, "leave.approve") && String(leave.approver ?? "") === actor.id && !own) return true;
  if (!can(actor, "leave.manage") || !(await inHrScope(actor, leave.user))) return false;
  return !own || can(actor, "people.editSelf");
}

const decideSchema = z.object({ decision: z.enum(["approve", "reject"]), comment: optionalText(500) });

/** Manager/HR approves or rejects. Approval updates the balance and marks the days in attendance. */
export async function decideLeave(actor: SessionUser, id: string, body: unknown) {
  const input = parse(decideSchema, body);
  if (input.decision === "reject" && !input.comment) throw badRequest("Add a comment explaining the rejection", { comment: "Required when rejecting" });
  const leave = await LeaveRequest.findById(id);
  if (!leave) throw notFound("Leave request");
  if (!(await mayDecide(actor, leave))) throw forbidden("You can't decide this leave request");
  if (leave.status !== "pending") throw badRequest(`This leave is already ${leave.status}`);
  const types = await listLeaveTypes();
  const type = types.find((t) => t.key === leave.type);
  const code = type?.code ?? leave.type.toUpperCase();

  if (input.decision === "approve") {
    if (type?.quota != null && type.active) {
      const balance = (await getBalances(leave.user, Number(leave.from.slice(0, 4)), [type]))[0];
      if (leave.days > (balance.available ?? 0)) {
        throw badRequest(`Only ${balance.available} ${code} days left — adjust the balance or ask the employee to apply for unpaid leave`);
      }
    }
    const employee = await User.findById(leave.user).select("workMarket calendar").lean();
    const cal = await getWorkCalendar(leave.from, leave.to, calendarOf(employee ?? {}));
    // Attendance is only written for working days; off days inside a "sandwich" leave stay weekly off / holiday.
    const days = workingDays(leave.from, leave.to, cal);
    const worked = new Set(await Attendance.find({ user: leave.user, day: { $in: days }, checkIn: { $exists: true, $ne: null } }).distinct("day"));
    const status = leave.paid ? "paid_leave" : leave.halfDay ? "half_day" : "unpaid_leave";
    const ops = days
      .filter((d) => !worked.has(d))
      .map((day) => ({
        updateOne: {
          filter: { user: leave.user, day },
          update: { $set: { status, source: "leave", leave: leave._id, markedBy: actor._id, remarks: `${leave.leaveCode} ${code}${leave.halfDay ? " (half day)" : ""}`, late: false } },
          upsert: true,
        },
      }));
    if (ops.length) await Attendance.bulkWrite(ops);
  }

  leave.set({ status: input.decision === "approve" ? "approved" : "rejected", comment: input.comment, decidedBy: actor._id, decidedAt: new Date() });
  await leave.save();
  await audit({ user: actor._id, action: "update", entity: "leave", entityId: leave._id, entityCode: leave.leaveCode, changes: { status: leave.status, comment: input.comment } });
  await notify([leave.user], {
    type: "leave_decided",
    title: `Leave ${leave.status}: ${leave.leaveCode}`,
    message: `${actor.name} ${leave.status} your ${code} from ${formatDay(leave.from)}${input.comment ? `: ${input.comment}` : ""}`,
    link: "/leaves",
  });
}

// ---------------------------------------------------------------- Lists

export type LeaveRow = {
  _id: string;
  leaveCode: string;
  type: string;
  from: string;
  to: string;
  halfDay: boolean;
  days: number;
  paid: boolean;
  reason: string;
  status: LeaveStatus;
  comment?: string;
  decidedAt?: string;
  createdAt: string;
  user?: { _id: string; name: string; employeeCode: string; role: Role; workMarket?: string | null; calendar?: string | null } | null;
  approver?: { _id: string; name: string } | null;
  decidedBy?: { _id: string; name: string } | null;
};

const findLeaves = (filter: Record<string, unknown>, sort: Record<string, 1 | -1> = { from: -1 }) =>
  LeaveRequest.find(filter)
    .sort(sort)
    .populate("user", "name employeeCode role workMarket calendar")
    .populate("approver", "name")
    .populate("decidedBy", "name")
    .lean()
    .then((rows) => serialize(rows) as unknown as LeaveRow[]);

/** One page of leave requests plus the total, for the HR lists. */
async function findLeavesPage(filter: Record<string, unknown>, sort: Record<string, 1 | -1>, params: SearchParams): Promise<Paginated<LeaveRow>> {
  const { page, limit, skip } = pageOptions(params, 50);
  const [rows, total] = await Promise.all([
    LeaveRequest.find(filter)
      .sort({ ...sort, _id: 1 })
      .skip(skip)
      .limit(limit)
      .populate("user", "name employeeCode role workMarket calendar")
      .populate("approver", "name")
      .populate("decidedBy", "name")
      .lean(),
    LeaveRequest.countDocuments(filter),
  ]);
  return { data: serialize(rows) as unknown as LeaveRow[], total, page, limit };
}

export const listMyLeaves = (user: SessionUser, year: number) =>
  findLeaves({ user: user._id, from: { $gte: `${year}-01-01`, $lte: `${year}-12-31` } });

async function approvalFilter(viewer: SessionUser): Promise<Record<string, unknown> | null> {
  const assigned = can(viewer, "leave.approve") ? [{ approver: viewer._id }] : [];
  if (can(viewer, "leave.manage")) {
    // HR: everyone under their market(s) (not themselves unless Admin), plus anything sent to them as manager.
    const ids = await peopleInScope(viewer, "leave.manage");
    const users = (ids ?? null) && ids!.filter((id) => can(viewer, "people.editSelf") || String(id) !== viewer.id);
    const mine = users ? { user: { $in: users } } : can(viewer, "people.editSelf") ? {} : { user: { $ne: viewer._id } };
    return { status: "pending", $or: [mine, ...assigned] };
  }
  return assigned.length ? { status: "pending", ...assigned[0] } : null;
}

/** Pending requests the viewer can decide (one page, oldest first). */
export async function listApprovals(viewer: SessionUser, params: SearchParams = {}): Promise<Paginated<LeaveRow>> {
  const filter = await approvalFilter(viewer);
  return filter ? findLeavesPage(filter, { from: 1 }, params) : { data: [], total: 0, page: 1, limit: 50 };
}

export async function countPendingApprovals(viewer: SessionUser) {
  const filter = await approvalFilter(viewer);
  return filter ? LeaveRequest.countDocuments(filter) : 0;
}

/** Team leave calendar: approved and pending leave overlapping a month, for people the viewer can see. */
async function teamLeaveFilter(viewer: SessionUser, month: string, market?: string | null) {
  const ids = await peopleInScope(viewer, "leave.approve", market);
  return { status: { $in: ["approved", "pending"] }, from: { $lte: `${month}-31` }, to: { $gte: `${month}-01` }, ...(ids ? { user: { $in: ids } } : {}) };
}

/** Everyone's leave in a month (for the export). */
export async function listTeamLeaves(viewer: SessionUser, month: string, market?: string | null) {
  return findLeaves(await teamLeaveFilter(viewer, month, market), { from: 1 });
}

/** Team leave calendar, one page at a time. */
export async function listTeamLeavesPage(viewer: SessionUser, month: string, market: string | null | undefined, params: SearchParams) {
  return findLeavesPage(await teamLeaveFilter(viewer, month, market), { from: 1 }, params);
}

export type BalanceRow = { _id: string; name: string; employeeCode: string; role: Role; market: Market; balances: Balance[] };

/** Balance of every visible active employee for a year. */
export async function listBalances(viewer: SessionUser, year: number, market?: string | null): Promise<BalanceRow[]> {
  return (await balancesPage(viewer, year, market, null)).data;
}

/**
 * Balances are computed per person (several queries each), so only the requested page of people is
 * computed. `params = null` computes everyone (the Excel export).
 */
export async function balancesPage(viewer: SessionUser, year: number, market: string | null | undefined, params: SearchParams | null): Promise<Paginated<BalanceRow>> {
  const ids = await peopleInScope(viewer, "leave.approve", market);
  const filter = { isActive: true, ...(ids ? { _id: { $in: ids } } : {}) };
  const { page, limit, skip } = params ? pageOptions(params, 50) : { page: 1, limit: 0, skip: 0 };
  const [people, types, total] = await Promise.all([
    User.find(filter).sort({ name: 1, _id: 1 }).skip(skip).limit(limit).select("name employeeCode role workMarket calendar").lean(),
    listLeaveTypes(true),
    User.countDocuments(filter),
  ]);
  const data = await Promise.all(
    people.map(async (p) => ({ _id: String(p._id), name: p.name, employeeCode: p.employeeCode, role: p.role, market: calendarOf(p), balances: await getBalances(p._id, year, types) })),
  );
  return { data, total, page, limit: limit || total };
}

const adjustSchema = z.object({
  user: objectId("Employee"),
  type: z.string({ error: "Choose a leave type" }).min(1, "Choose a leave type"),
  direction: z.enum(["add", "deduct"]).default("add"),
  days: z.coerce.number({ error: "Enter days" }).positive("Enter more than 0").max(365, "Must be 365 days or less"),
  year: z.coerce.number({ error: "Enter a year" }).int("Enter a year").min(2000, "Enter a year between 2000 and 2100").max(2100, "Enter a year between 2000 and 2100"),
  reason: requiredText("Reason", 300),
});

/** HR adds or removes days from an employee's balance (e.g. joining mid-year, special grant). */
export async function adjustBalance(actor: SessionUser, body: unknown) {
  const input = parse(adjustSchema, body);
  if (!can(actor, "people.editSelf") && input.user === actor.id) throw forbidden("Ask an Admin to change your own leave balance");
  await assertPersonInScope(actor, "leave.manage", input.user);
  const type = (await listLeaveTypes()).find((t) => t.key === input.type);
  if (!type) throw badRequest("Choose a leave type", { type: "Unknown" });
  if (type.quota == null) throw badRequest(`${type.code} has no limit, so there is no balance to adjust`, { type: "No balance" });
  const employee = await User.findOne({ _id: input.user, isActive: true }).select("employeeCode").lean();
  if (!employee) throw notFound("Employee");
  const days = input.direction === "add" ? input.days : -input.days;
  await LeaveAdjustment.create({ user: input.user, year: input.year, type: input.type, days, reason: input.reason, adjustedBy: actor._id });
  await audit({ user: actor._id, action: "update", entity: "leave_balance", entityCode: `${employee.employeeCode} ${input.year}`, changes: { type: type.code, days, reason: input.reason } });
}

// ---------------------------------------------------------------- Reports

/** Monthly leave report (Requirement doc §7). */
export async function leaveReport(viewer: SessionUser, month: string, market?: string | null): Promise<Table> {
  const [rows, types] = await Promise.all([listTeamLeaves(viewer, month, market), listLeaveTypes()]);
  return {
    title: `Leave ${formatMonthKey(month)}`,
    columns: [
      { key: "leaveCode", label: "Request" },
      { key: "employeeCode", label: "Code" },
      { key: "name", label: "Employee" },
      { key: "type", label: "Type" },
      { key: "paidText", label: "Paid" },
      { key: "from", label: "From" },
      { key: "to", label: "To" },
      { key: "days", label: "Days", format: "number" },
      { key: "status", label: "Status" },
      { key: "reason", label: "Reason" },
      { key: "approvedBy", label: "Decided by" },
    ],
    rows: rows.map((r) => ({
      ...r,
      employeeCode: r.user?.employeeCode,
      name: r.user?.name,
      type: typeLabel(types, r.type),
      paidText: r.paid ? "Yes" : "No",
      status: LEAVE_STATUSES.label(r.status),
      approvedBy: r.decidedBy?.name ?? "",
    })),
  };
}

/** Employee leave balance report (Requirement doc §7). */
export async function balanceReport(viewer: SessionUser, year: number, market?: string | null): Promise<Table> {
  const [rows, types] = await Promise.all([listBalances(viewer, year, market), listLeaveTypes(true)]);
  const cols = types.flatMap((t) =>
    t.quota != null
      ? [
          { key: `${t.key}_entitled`, label: `${t.code} entitled`, format: "number" as const },
          { key: `${t.key}_used`, label: `${t.code} used`, format: "number" as const },
          { key: `${t.key}_available`, label: `${t.code} available`, format: "number" as const },
        ]
      : [{ key: `${t.key}_used`, label: `${t.code} taken`, format: "number" as const }],
  );
  const roles = await roleDirectory();
  return {
    title: `Leave balances ${year}`,
    columns: [{ key: "employeeCode", label: "Code" }, { key: "name", label: "Employee" }, { key: "role", label: "Role" }, ...cols],
    rows: rows.map((r) => ({
      employeeCode: r.employeeCode,
      name: r.name,
      role: roles.label(r.role),
      ...Object.fromEntries(
        r.balances.flatMap((b) => [
          [`${b.type}_entitled`, b.entitled == null ? null : b.entitled + b.carriedForward + b.adjusted],
          [`${b.type}_used`, b.used],
          [`${b.type}_available`, b.available],
        ]),
      ),
    })),
  };
}

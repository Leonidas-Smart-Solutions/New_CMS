import "server-only";
import { z } from "zod";
import type { Types } from "mongoose";
import type { SessionUser } from "@/lib/auth";
import {
  ATTENDANCE_STATUSES,
  FUTURE_ATTENDANCE_STATUSES,
  MARKETS,
  calendarOf,
  type AttendanceStatus,
  type Market,
  type Role,
} from "@/lib/constants";
import { badRequest, conflict, forbidden, notFound } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { roleDirectory } from "./role.service";
import type { Table } from "@/lib/excel";
import {
  daysOfMonth,
  formatDay,
  formatMonthKey,
  formatTime,
  minutesOfDay,
  parseClock,
  toDateInput,
  weekdayOf,
} from "@/lib/dates";
import { serialize } from "@/lib/serialize";
import { dayString, optionalDate, optionalText, parse, objectId } from "@/lib/validation";
import { Attendance, User } from "@/models";
import { audit } from "./audit.service";
import { notify } from "./notification.service";
import { assertPersonInScope, peopleInScope } from "./scope";
import { calendarsFor, getAttendanceRules, monthCalendar, monthCalendars, type AttendanceRules, type WorkCalendar } from "./attendance-config.service";

// ---------------------------------------------------------------- Day rules

/** What a calendar day counts as: a recorded status, or one of the derived kinds. */
export type DayKind = AttendanceStatus | "weekly_off" | "unmarked" | "upcoming";

export const DAY_KIND_LABELS: Record<Exclude<DayKind, AttendanceStatus>, string> = {
  weekly_off: "Weekly off",
  unmarked: "Not marked",
  upcoming: "Upcoming",
};
export const dayKindLabel = (kind: DayKind) =>
  kind in DAY_KIND_LABELS ? DAY_KIND_LABELS[kind as keyof typeof DAY_KIND_LABELS] : ATTENDANCE_STATUSES.label(kind);

const payFactor = (status: string) => ATTENDANCE_STATUSES.list.find((s) => s.value === status)?.payFactor ?? 0;

/** A recorded status wins; otherwise a company holiday, a weekly off, a day still ahead, or "not marked". */
export function classifyDay(day: string, status: AttendanceStatus | undefined, cal: WorkCalendar, today = toDateInput()): DayKind {
  if (status) return status;
  if (cal.holidays.has(day)) return "holiday";
  if (cal.weeklyOff.includes(weekdayOf(day))) return "weekly_off";
  return day > today ? "upcoming" : "unmarked";
}

export type MonthSummary = Record<DayKind, number> & { late: number; daysInMonth: number; payableDays: number; lopDays: number };

/**
 * Turns a month of attendance records into day counts and payable days.
 * Paid: present, paid leave, holiday, weekly off, and days still ahead (assumed worked); half day = 0.5.
 * Loss of pay: absent, unpaid leave, and past working days nobody marked.
 */
export function summarizeMonth(
  month: string,
  records: { day: string; status: AttendanceStatus; late?: boolean | null }[],
  cal: WorkCalendar,
  today = toDateInput(),
): MonthSummary {
  const byDay = new Map(records.map((r) => [r.day, r]));
  const days = daysOfMonth(month);
  const counts = Object.fromEntries([...ATTENDANCE_STATUSES.values, "weekly_off", "unmarked", "upcoming"].map((k) => [k, 0])) as Record<DayKind, number>;
  let payable = 0;
  let late = 0;
  for (const day of days) {
    const record = byDay.get(day);
    const kind = classifyDay(day, record?.status, cal, today);
    counts[kind] += 1;
    if (record?.late) late += 1;
    payable += record ? payFactor(record.status) : kind === "unmarked" ? 0 : 1;
  }
  return { ...counts, late, daysInMonth: days.length, payableDays: payable, lopDays: days.length - payable };
}

const isLate = (checkIn: Date, rules: AttendanceRules) =>
  minutesOfDay(checkIn) > parseClock(rules.officeStart) + rules.lateGraceMinutes;
const minutesBetween = (from: Date, to: Date) => Math.max(0, Math.round((to.getTime() - from.getTime()) / 60_000));

// ---------------------------------------------------------------- Self check-in / check-out

export type AttendanceRecord = {
  _id: string;
  day: string;
  status: AttendanceStatus;
  checkIn?: string;
  checkOut?: string;
  workedMinutes?: number;
  breaks?: { start: string; end?: string }[];
  breakMinutes?: number;
  late?: boolean;
  remarks?: string;
  source?: "self" | "hr" | "leave";
  markedBy?: { _id: string; name: string } | null;
};

export async function getMyToday(user: SessionUser) {
  const record = await Attendance.findOne({ user: user._id, day: toDateInput() }).lean();
  return record ? (serialize(record) as unknown as AttendanceRecord) : null;
}

const checkSchema = z.object({ action: z.enum(["in", "out", "break_start", "break_end"]) });

type BreakSpan = { start: Date; end?: Date | null };
/** Total minutes of finished breaks (an open break counts up to `until`). */
export const breakMinutesOf = (breaks: BreakSpan[] = [], until = new Date()) =>
  breaks.reduce((total, b) => total + minutesBetween(b.start, b.end ?? until), 0);
const openBreak = (breaks: BreakSpan[] = []) => breaks.find((b) => !b.end);

/** Employee clicks Check in / Start break / End break / Check out (dashboard or Attendance page). */
export async function checkInOut(user: SessionUser, body: unknown) {
  const { action } = parse(checkSchema, body);
  const now = new Date();
  const day = toDateInput(now);
  const [record, rules] = await Promise.all([Attendance.findOne({ user: user._id, day }), getAttendanceRules(user.calendar)]);

  if (action === "in") {
    if (record?.checkIn) throw conflict(`You already checked in today at ${formatTime(record.checkIn)}`);
    if (record) throw conflict(`Today is marked as ${ATTENDANCE_STATUSES.label(record.status)} — ask HR to change it if you are working`);
    const late = isLate(now, rules);
    await Attendance.create({ user: user._id, day, status: "present", checkIn: now, late, source: "self" });
    return { message: late ? `Checked in at ${formatTime(now)} (late)` : `Checked in at ${formatTime(now)}` };
  }

  if (!record?.checkIn) throw badRequest("Check in first");
  if (record.checkOut) throw conflict(`You already checked out today at ${formatTime(record.checkOut)}`);
  const breaks: BreakSpan[] = (record.breaks ?? []).map((b) => ({ start: b.start, end: b.end ?? null }));

  if (action === "break_start") {
    if (openBreak(breaks)) throw conflict("You are already on a break");
    record.set({ breaks: [...breaks, { start: now }] });
    await record.save();
    return { message: `Break started at ${formatTime(now)}` };
  }

  if (action === "break_end") {
    const open = openBreak(breaks);
    if (!open) throw badRequest("You are not on a break");
    open.end = now;
    record.set({ breaks, breakMinutes: breakMinutesOf(breaks, now) });
    await record.save();
    return { message: `Break ended — ${minutesBetween(open.start, now)} min` };
  }

  // Check out: an open break ends now, and break time is not counted as work.
  const open = openBreak(breaks);
  if (open) open.end = now;
  const breakMinutes = breakMinutesOf(breaks, now);
  const worked = Math.max(0, minutesBetween(record.checkIn, now) - breakMinutes);
  record.set({ checkOut: now, breaks, breakMinutes, workedMinutes: worked });
  if (record.status === "present" && worked < rules.halfDayBelowMinutes) record.status = "half_day";
  await record.save();
  return { message: `Checked out at ${formatTime(now)}` };
}

// ---------------------------------------------------------------- HR marking

const dayField = dayString("Date");
const notLater = (d: Date | undefined) => !d || d.getTime() <= Date.now() + 60_000;

const markSchema = z
  .object({
    user: objectId("Employee"),
    day: dayField,
    status: z.enum(ATTENDANCE_STATUSES.values, "Choose a status"),
    checkIn: optionalDate,
    checkOut: optionalDate,
    remarks: optionalText(500),
  })
  .refine((v) => !v.checkIn || !v.checkOut || v.checkOut > v.checkIn, { path: ["checkOut"], message: "Check-out must be after check-in" })
  .refine((v) => notLater(v.checkIn), { path: ["checkIn"], message: "Check-in can't be in the future" })
  .refine((v) => notLater(v.checkOut), { path: ["checkOut"], message: "Check-out can't be in the future" })
  .refine((v) => !v.checkIn || toDateInput(v.checkIn) === v.day, { path: ["checkIn"], message: "Check-in must be on the same date" })
  .refine((v) => !v.checkOut || toDateInput(v.checkOut) === v.day, { path: ["checkOut"], message: "Check-out must be on the same date" });

/** HR's own records are changed by someone else (Admin), so nobody approves their own attendance or pay. */
export function assertNotSelf(actor: SessionUser, userId: string, what: string) {
  if (!can(actor, "people.editSelf") && userId === actor.id) throw forbidden(`Ask an Admin to change your own ${what}`);
}

/** An active employee the actor's HR scope covers (domestic HR can't mark international staff). */
async function activeEmployee(actor: SessionUser, id: string) {
  await assertPersonInScope(actor, "attendance.manage", id);
  const user = await User.findOne({ _id: id, isActive: true }).select("name employeeCode workMarket calendar").lean();
  if (!user) throw badRequest("Choose an active employee", { user: "Not active" });
  return { ...user, calendar: calendarOf(user) };
}

/** HR/Admin marks or corrects one employee's day. */
export async function markAttendance(actor: SessionUser, body: unknown) {
  const input = parse(markSchema, body);
  assertNotSelf(actor, input.user, "attendance");
  const employee = await activeEmployee(actor, input.user);
  if (input.day > toDateInput() && !FUTURE_ATTENDANCE_STATUSES.includes(input.status)) {
    throw badRequest("Future dates can only be marked as leave or holiday", { status: "Leave or holiday only" });
  }

  const [before, rules] = await Promise.all([Attendance.findOne({ user: input.user, day: input.day }).lean(), getAttendanceRules(employee.calendar)]);
  const checkIn = input.checkIn ?? (input.status === "present" || input.status === "half_day" ? before?.checkIn : undefined);
  const checkOut = input.checkOut ?? (checkIn ? before?.checkOut : undefined);
  await Attendance.updateOne(
    { user: input.user, day: input.day },
    {
      $set: {
        status: input.status,
        checkIn: checkIn ?? null,
        checkOut: checkOut ?? null,
        workedMinutes: checkIn && checkOut ? Math.max(0, minutesBetween(checkIn, checkOut) - (before?.breakMinutes ?? 0)) : null,
        late: checkIn ? isLate(checkIn, rules) : false,
        remarks: input.remarks ?? "",
        source: "hr",
        markedBy: actor._id,
      },
    },
    { upsert: true },
  );

  await audit({
    user: actor._id,
    action: before ? "update" : "create",
    entity: "attendance",
    entityCode: `${employee.employeeCode} ${input.day}`,
    changes: { status: { from: before?.status ?? null, to: input.status } },
  });
  if (input.user !== actor.id) {
    await notify([input.user], {
      type: "attendance_updated",
      title: "Attendance updated",
      message: `${actor.name} marked ${formatDay(input.day)} as ${ATTENDANCE_STATUSES.label(input.status)}`,
      link: `/attendance?month=${input.day.slice(0, 7)}`,
    });
  }
}

const fillSchema = z.object({
  user: objectId("Employee"),
  month: z.string().regex(/^\d{4}-\d{2}$/, "Month is invalid"),
  status: z.enum(ATTENDANCE_STATUSES.values).default("present"),
});

/** Fills every past working day nobody marked (e.g. an employee forgot to check in all month). */
export async function fillUnmarked(actor: SessionUser, body: unknown) {
  const input = parse(fillSchema, body);
  assertNotSelf(actor, input.user, "attendance");
  const employee = await activeEmployee(actor, input.user);
  const today = toDateInput();
  const [markedDays, cal] = await Promise.all([
    Attendance.find({ user: input.user, day: { $regex: `^${input.month}` } }).distinct("day"),
    monthCalendar(input.month, employee.calendar),
  ]);
  const marked = new Set(markedDays);
  const days = daysOfMonth(input.month).filter((d) => !marked.has(d) && classifyDay(d, undefined, cal, today) === "unmarked");
  if (days.length) {
    await Attendance.insertMany(
      days.map((day) => ({ user: input.user, day, status: input.status, source: "hr", markedBy: actor._id, remarks: "Filled by HR" })),
      { ordered: false },
    );
  }
  await audit({
    user: actor._id,
    action: "update",
    entity: "attendance",
    entityCode: `${employee.employeeCode} ${input.month}`,
    changes: { filled: days.length, status: input.status },
  });
  return { message: `${days.length} unmarked days set to ${ATTENDANCE_STATUSES.label(input.status)}` };
}

// ---------------------------------------------------------------- Views

type Person = {
  _id: Types.ObjectId;
  name: string;
  employeeCode: string;
  role: Role;
  designation?: string;
  team?: { name: string } | null;
  workMarket?: string | null;
  calendar?: string | null;
};

/** Active employees whose attendance the viewer may see (optionally one market: ?market=). */
async function peopleFor(viewer: SessionUser, market?: string | null) {
  const ids = await peopleInScope(viewer, "attendance.view", market);
  return User.find({ isActive: true, ...(ids ? { _id: { $in: ids } } : {}) })
    .sort({ name: 1 })
    .select("name employeeCode role designation team workMarket calendar")
    .populate("team", "name")
    .lean<Person[]>();
}

const personInfo = (p: Person) => ({
  _id: String(p._id),
  name: p.name,
  employeeCode: p.employeeCode,
  role: p.role,
  team: p.team?.name ?? null,
  /** Which work calendar (and HR team) they fall under. */
  market: calendarOf(p) as Market,
});

export type RegisterRow = ReturnType<typeof personInfo> & { kind: DayKind; record: AttendanceRecord | null; holidayName?: string };

/** Daily register: every visible employee with their status for one date. */
export async function getDailyRegister(viewer: SessionUser, day: string, market?: string | null): Promise<RegisterRow[]> {
  const people = await peopleFor(viewer, market);
  const [records, calOf] = await Promise.all([
    Attendance.find({ day, user: { $in: people.map((p) => p._id) } }).populate("markedBy", "name").lean(),
    calendarsFor(day, day),
  ]);
  const byUser = new Map(records.map((r) => [String(r.user), serialize(r) as unknown as AttendanceRecord]));
  const today = toDateInput();
  return people.map((p) => {
    const info = personInfo(p);
    const cal = calOf(info.market);
    const record = byUser.get(String(p._id)) ?? null;
    return { ...info, kind: classifyDay(day, record?.status, cal, today), record, holidayName: cal.holidays.get(day) };
  });
}

export type SummaryRow = ReturnType<typeof personInfo> & { summary: MonthSummary };

/** Monthly summary: day counts and payable days per visible employee. */
export async function getMonthlySummary(viewer: SessionUser, month: string, market?: string | null): Promise<SummaryRow[]> {
  const people = await peopleFor(viewer, market);
  const [records, calOf] = await Promise.all([
    Attendance.find({ day: { $regex: `^${month}` }, user: { $in: people.map((p) => p._id) } }).select("user day status late").lean(),
    monthCalendars(month),
  ]);
  const byUser = new Map<string, typeof records>();
  records.forEach((r) => byUser.set(String(r.user), [...(byUser.get(String(r.user)) ?? []), r]));
  return people.map((p) => {
    const info = personInfo(p);
    return { ...info, summary: summarizeMonth(month, byUser.get(String(p._id)) ?? [], calOf(info.market)) };
  });
}

/** One employee's month as calendar cells (own attendance, or someone the viewer may see). */
export async function getEmployeeMonth(viewer: SessionUser, userId: string, month: string) {
  const ids = await peopleInScope(viewer, "attendance.view");
  if (ids && !ids.some((id) => String(id) === userId)) throw notFound("Employee");
  const employee = await User.findById(userId).select("name employeeCode role workMarket calendar").lean();
  if (!employee) throw notFound("Employee");
  const market = calendarOf(employee);

  const [records, cal] = await Promise.all([
    Attendance.find({ user: userId, day: { $regex: `^${month}` } }).populate("markedBy", "name").lean(),
    monthCalendar(month, market),
  ]);
  const rows = serialize(records) as unknown as AttendanceRecord[];
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const today = toDateInput();
  return {
    employee: { _id: userId, name: employee.name, employeeCode: employee.employeeCode, role: employee.role, market },
    days: daysOfMonth(month).map((day) => ({
      day,
      kind: classifyDay(day, byDay.get(day)?.status, cal, today),
      record: byDay.get(day) ?? null,
      holidayName: cal.holidays.get(day),
    })),
    summary: summarizeMonth(month, rows, cal),
  };
}

/** Same data as the monthly summary, shaped for Excel/CSV export. */
export async function attendanceTable(viewer: SessionUser, month: string, market?: string | null): Promise<Table> {
  const roles = await roleDirectory();
  const rows = await getMonthlySummary(viewer, month, market);
  return {
    title: `Attendance ${formatMonthKey(month)}`,
    columns: [
      { key: "employeeCode", label: "Code" },
      { key: "name", label: "Employee" },
      { key: "role", label: "Role" },
      { key: "team", label: "Team" },
      { key: "market", label: "Calendar" },
      ...ATTENDANCE_STATUSES.list.map((s) => ({ key: s.value, label: s.label, format: "number" as const })),
      { key: "weekly_off", label: "Weekly off", format: "number" },
      { key: "unmarked", label: "Not marked", format: "number" },
      { key: "late", label: "Late", format: "number" },
      { key: "payableDays", label: "Payable days", format: "number" },
      { key: "lopDays", label: "Loss-of-pay days", format: "number" },
    ],
    rows: rows.map((r) => ({ ...r.summary, employeeCode: r.employeeCode, name: r.name, role: roles.label(r.role), team: r.team ?? "", market: MARKETS.label(r.market) })),
  };
}

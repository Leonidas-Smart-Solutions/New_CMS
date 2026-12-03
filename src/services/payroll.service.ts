import "server-only";
import { z } from "zod";
import type { Types } from "mongoose";
import type { SessionUser } from "@/lib/auth";
import {
  SALARY_DEDUCTIONS,
  SALARY_EARNINGS,
  type DeductionKey,
  type EarningKey,
  type PayslipStatus,
  type Role,
  MARKETS,
  calendarOf,
  type Market,
} from "@/lib/constants";
import { badRequest, forbidden, notFound } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { roleDirectory } from "./role.service";
import type { Table } from "@/lib/excel";
import { endOfDay, formatMonthKey, monthKey, parseDateInput, daysOfMonth } from "@/lib/dates";
import { serialize } from "@/lib/serialize";
import { MAX_AMOUNT, optionalDate, optionalNumber, optionalText, parse } from "@/lib/validation";
import { Attendance, Payslip, SalaryStructure, User, nextCode } from "@/models";
import { audit, diff } from "./audit.service";
import { notify } from "./notification.service";
import { assertPersonInScope, peopleFilter, peopleInScope } from "./scope";
import { assertNotSelf, summarizeMonth, type MonthSummary } from "./attendance.service";
import { monthCalendars } from "./attendance-config.service";

type Amounts<K extends string> = Record<K, number>;
export type Structure = Amounts<EarningKey> & Amounts<DeductionKey>;

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const pick = <K extends string>(keys: readonly { key: K }[], source: Partial<Record<string, unknown>>) =>
  Object.fromEntries(keys.map(({ key }) => [key, Number(source[key] ?? 0)])) as Amounts<K>;

export const grossOf = (s: Partial<Structure>) => sum(SALARY_EARNINGS.map(({ key }) => Number(s[key] ?? 0)));
export const fixedDeductionsOf = (s: Partial<Structure>) => sum(SALARY_DEDUCTIONS.map(({ key }) => Number(s[key] ?? 0)));

/**
 * The payroll formula, in one place:
 *   earned component = monthly amount × payable days ÷ days in month  (rounded to ₹1)
 *   loss of pay      = gross − earned gross
 *   net pay          = earned gross + bonus − fixed deductions − one-off deduction   (never below 0)
 */
export function calculatePay(structure: Structure, summary: Pick<MonthSummary, "daysInMonth" | "payableDays">, bonus = 0, extraDeduction = 0) {
  const ratio = summary.daysInMonth ? summary.payableDays / summary.daysInMonth : 0;
  const full = pick(SALARY_EARNINGS, structure);
  const earnings = Object.fromEntries(Object.entries(full).map(([k, v]) => [k, Math.round(v * ratio)])) as Amounts<EarningKey>;
  const deductions = pick(SALARY_DEDUCTIONS, structure);
  const grossSalary = sum(Object.values(full));
  const earnedGross = sum(Object.values(earnings));
  const totalDeductions = sum(Object.values(deductions)) + extraDeduction;
  return {
    earnings,
    deductions,
    grossSalary,
    earnedGross,
    lopDeduction: grossSalary - earnedGross,
    totalDeductions,
    netPay: Math.max(0, earnedGross + bonus - totalDeductions),
  };
}

// ---------------------------------------------------------------- Salary structures

type PersonRow = {
  _id: string;
  name: string;
  employeeCode: string;
  role: Role;
  designation?: string;
  team?: { name: string } | null;
  workMarket?: string | null;
  calendar?: string | null;
};
/** Work calendar / HR market of a person row. */
export const marketOfPerson = (p: { workMarket?: string | null; calendar?: string | null } | null | undefined): Market => calendarOf(p ?? {});
export type SalaryRow = PersonRow & { structure: (Structure & { effectiveFrom?: string; bankAccount?: string }) | null; gross: number; fixedDeductions: number };

/** Every visible active employee with their current salary (or none set yet). */
export async function listSalaries(viewer: SessionUser, market?: string | null): Promise<SalaryRow[]> {
  const ids = await peopleInScope(viewer, "payroll.view", market);
  const people = await User.find({ isActive: true, ...(ids ? { _id: { $in: ids } } : {}) })
    .sort({ name: 1 })
    .select("name employeeCode role designation team workMarket calendar")
    .populate("team", "name")
    .lean();
  const structures = await SalaryStructure.find({ user: { $in: people.map((p) => p._id) } }).lean();
  const byUser = new Map(structures.map((s) => [String(s.user), serialize(s) as unknown as SalaryRow["structure"]]));
  return (serialize(people) as unknown as PersonRow[]).map((p) => {
    const structure = byUser.get(p._id) ?? null;
    return { ...p, structure, gross: structure ? grossOf(structure) : 0, fixedDeductions: structure ? fixedDeductionsOf(structure) : 0 };
  });
}

const salarySchema = z.object({
  basic: z.coerce.number({ error: "Basic salary is required" }).positive("Basic salary must be more than 0").max(MAX_AMOUNT, "That amount looks too large"),
  ...Object.fromEntries(
    [...SALARY_EARNINGS, ...SALARY_DEDUCTIONS].filter(({ key }) => key !== "basic").map(({ key }) => [key, optionalNumber]),
  ),
  effectiveFrom: optionalDate,
  bankAccount: optionalText(40),
});

/** HR/Admin sets an employee's monthly salary. Changes are audit-logged (old → new). */
export async function saveSalary(actor: SessionUser, userId: string, body: unknown) {
  const raw = parse(salarySchema, body) as Record<string, unknown>;
  assertNotSelf(actor, userId, "salary");
  await assertPersonInScope(actor, "payroll.manage", userId);
  const user = await User.findOne({ _id: userId, isActive: true }).select("employeeCode").lean();
  if (!user) throw notFound("Employee");

  const input = { ...pick([...SALARY_EARNINGS, ...SALARY_DEDUCTIONS], raw), effectiveFrom: raw.effectiveFrom, bankAccount: raw.bankAccount };
  if (fixedDeductionsOf(input) > grossOf(input)) throw badRequest("Deductions can't be more than the gross salary");

  const before = await SalaryStructure.findOne({ user: userId }).lean();
  await SalaryStructure.updateOne({ user: userId }, { $set: { ...input, updatedBy: actor._id } }, { upsert: true });
  await audit({
    user: actor._id,
    action: before ? "update" : "create",
    entity: "salary",
    entityId: user._id,
    entityCode: user.employeeCode,
    changes: diff((before ?? {}) as Record<string, unknown>, input),
  });
}

// ---------------------------------------------------------------- Monthly payroll

const monthSchema = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a month") });

/**
 * Creates (or recalculates) draft payslips for a month from each employee's salary and attendance.
 * Paid payslips are never touched. Bonus / one-off deductions already entered on a draft are kept.
 */
export async function generatePayroll(actor: SessionUser, body: unknown) {
  const { month } = parse(monthSchema, body);
  if (month > monthKey()) throw badRequest("Payroll can't be generated for a future month", { month: "Future month" });

  const monthEnd = endOfDay(parseDateInput(daysOfMonth(month).at(-1)!));
  // Only the people this HR person handles (domestic HR runs domestic payroll); each on their own calendar.
  const ids = await peopleInScope(actor, "payroll.manage");
  const people = await User.find({ isActive: true, createdAt: { $lte: monthEnd }, ...(ids ? { _id: { $in: ids } } : {}) }).select("_id workMarket calendar").lean();
  const marketOf = new Map(people.map((p) => [String(p._id), calendarOf(p)]));
  const structures = await SalaryStructure.find({ user: { $in: people.map((p) => p._id) } }).lean();
  const existing = new Map((await Payslip.find({ month, user: { $in: people.map((p) => p._id) } }).lean()).map((p) => [String(p.user), p]));
  const records = await Attendance.find({ day: { $regex: `^${month}` }, user: { $in: structures.map((s) => s.user) } })
    .select("user day status late")
    .lean();

  const calOf = await monthCalendars(month);
  let created = 0;
  let updated = 0;
  let skippedPaid = 0;
  for (const s of structures) {
    const key = String(s.user);
    const current = existing.get(key);
    if (current?.status === "paid") {
      skippedPaid += 1;
      continue;
    }
    const summary = summarizeMonth(month, records.filter((r) => String(r.user) === key), calOf(marketOf.get(key) ?? "domestic"));
    const pay = calculatePay(s as unknown as Structure, summary, current?.bonus ?? 0, current?.extraDeduction ?? 0);
    const doc = {
      daysInMonth: summary.daysInMonth,
      payableDays: summary.payableDays,
      lopDays: summary.lopDays,
      attendance: summary,
      structure: pick([...SALARY_EARNINGS, ...SALARY_DEDUCTIONS], s),
      ...pay,
      generatedBy: actor._id,
    };
    if (current) {
      await Payslip.updateOne({ _id: current._id }, { $set: doc });
      updated += 1;
    } else {
      await Payslip.create({ ...doc, user: s.user, month, payslipCode: await nextCode("payslip", "PS") });
      created += 1;
    }
  }

  const missing = people.length - structures.length;
  await audit({ user: actor._id, action: "create", entity: "payroll", entityCode: month, changes: { created, updated, skippedPaid, missingSalary: missing } });
  const parts = [`${created} created`, `${updated} recalculated`];
  if (skippedPaid) parts.push(`${skippedPaid} already paid (unchanged)`);
  if (missing) parts.push(`${missing} employees have no salary set`);
  return { message: `Payroll for ${formatMonthKey(month)}: ${parts.join(", ")}.` };
}

export type PayslipRow = {
  _id: string;
  payslipCode: string;
  month: string;
  status: PayslipStatus;
  daysInMonth: number;
  payableDays: number;
  lopDays: number;
  attendance: MonthSummary;
  structure: Structure;
  earnings: Amounts<EarningKey>;
  deductions: Amounts<DeductionKey>;
  grossSalary: number;
  earnedGross: number;
  lopDeduction: number;
  totalDeductions: number;
  bonus: number;
  extraDeduction: number;
  netPay: number;
  remarks?: string;
  paidAt?: string;
  createdAt: string;
  user: PersonRow | null;
  paidBy?: { _id: string; name: string } | null;
  generatedBy?: { _id: string; name: string } | null;
};

const populateUser = { path: "user", select: "name employeeCode role designation team workMarket calendar", populate: { path: "team", select: "name" } };

/** Payslips for a month (people in scope, optionally one market), or with `mine` the viewer's own paid payslips. */
export async function listPayslips(viewer: SessionUser, opts: { month?: string; mine?: boolean; market?: string | null }) {
  const filter: Record<string, unknown> = opts.mine
    ? { user: viewer._id, status: "paid" }
    : { month: opts.month ?? monthKey(), ...peopleFilter(await peopleInScope(viewer, "payroll.view", opts.market)) };
  const rows = await Payslip.find(filter).sort(opts.mine ? { month: -1 } : { createdAt: 1 }).populate(populateUser).lean();
  const data = serialize(rows) as unknown as PayslipRow[];
  if (!opts.mine) data.sort((a, b) => (a.user?.name ?? "").localeCompare(b.user?.name ?? ""));
  return data;
}

export function payrollTotals(rows: PayslipRow[]) {
  return {
    employees: rows.length,
    gross: sum(rows.map((r) => r.earnedGross + r.bonus)),
    deductions: sum(rows.map((r) => r.totalDeductions)),
    net: sum(rows.map((r) => r.netPay)),
    paid: rows.filter((r) => r.status === "paid").length,
  };
}

/** One payslip: the employee's own (once paid), or anyone the viewer may see. */
export async function getPayslip(viewer: SessionUser, id: string) {
  const payslip = await Payslip.findById(id).populate(populateUser).populate("paidBy", "name").populate("generatedBy", "name").lean();
  if (!payslip) throw notFound("Payslip");
  const ownerId = String((payslip.user as unknown as { _id: Types.ObjectId })?._id ?? "");
  const ownPaid = ownerId === viewer.id && payslip.status === "paid";
  const ids = await peopleInScope(viewer, "payroll.view");
  const viewable = can(viewer, "payroll.view") && (ids === null || ids.some((x) => String(x) === ownerId));
  if (!ownPaid && !viewable) throw notFound("Payslip");
  return serialize(payslip) as unknown as PayslipRow;
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("adjust"), bonus: optionalNumber, extraDeduction: optionalNumber, remarks: optionalText(500) }),
  z.object({ action: z.literal("pay") }),
  z.object({ action: z.literal("reopen") }),
]);

/** Draft → adjust bonus/deduction → Paid (employee notified). Only an Admin can reopen a paid payslip. */
export async function updatePayslip(actor: SessionUser, id: string, body: unknown) {
  const input = parse(actionSchema, body);
  const payslip = await Payslip.findById(id);
  if (!payslip) throw notFound("Payslip");
  assertNotSelf(actor, String(payslip.user), "payslip");
  await assertPersonInScope(actor, "payroll.manage", String(payslip.user));

  if (input.action === "reopen") {
    if (!can(actor, "payroll.reopenPaid")) throw forbidden("Your role can't reopen a paid payslip");
    if (payslip.status !== "paid") throw badRequest("This payslip isn't paid yet");
    payslip.set({ status: "draft", paidAt: null, paidBy: null });
  } else {
    if (payslip.status !== "draft") throw badRequest("This payslip is already paid");
    if (input.action === "adjust") {
      const bonus = input.bonus ?? 0;
      const extraDeduction = input.extraDeduction ?? 0;
      const fixed = sum(Object.values((payslip.deductions ?? {}) as Record<string, number>));
      payslip.set({
        bonus,
        extraDeduction,
        remarks: input.remarks ?? "",
        totalDeductions: fixed + extraDeduction,
        netPay: Math.max(0, payslip.earnedGross + bonus - fixed - extraDeduction),
      });
    } else {
      payslip.set({ status: "paid", paidAt: new Date(), paidBy: actor._id });
    }
  }
  await payslip.save();
  await audit({ user: actor._id, action: "update", entity: "payslip", entityId: payslip._id, entityCode: payslip.payslipCode, changes: { action: input.action, netPay: payslip.netPay } });
  if (input.action === "pay") await notifyPaid([payslip]);
}

/** Marks every draft payslip of the month as paid (except the actor's own, unless Admin). */
export async function payAll(actor: SessionUser, body: unknown) {
  const { month } = parse(monthSchema, body);
  const ids = await peopleInScope(actor, "payroll.manage");
  const others = (ids ?? []).filter((id) => can(actor, "people.editSelf") || String(id) !== actor.id);
  const filter = {
    month,
    status: "draft" as const,
    ...(ids ? { user: { $in: others } } : can(actor, "people.editSelf") ? {} : { user: { $ne: actor._id } }),
  };
  const drafts = await Payslip.find(filter).lean();
  if (!drafts.length) throw badRequest("There are no draft payslips for this month");
  await Payslip.updateMany({ _id: { $in: drafts.map((d) => d._id) } }, { status: "paid", paidAt: new Date(), paidBy: actor._id });
  await audit({ user: actor._id, action: "update", entity: "payroll", entityCode: month, changes: { markedPaid: drafts.length } });
  await notifyPaid(drafts);
  return { message: `${drafts.length} payslips for ${formatMonthKey(month)} marked as paid` };
}

async function notifyPaid(payslips: { _id: Types.ObjectId; user: Types.ObjectId; month: string; netPay: number }[]) {
  for (const p of payslips) {
    await notify([p.user], {
      type: "payslip_paid",
      title: `Salary paid: ${formatMonthKey(p.month)}`,
      message: `Your salary of ₹${p.netPay.toLocaleString("en-IN")} for ${formatMonthKey(p.month)} has been paid.`,
      link: `/payroll/${p._id}`,
    });
  }
}

/** Payroll register for Excel/CSV export. */
export async function payrollTable(viewer: SessionUser, month: string, market?: string | null): Promise<Table> {
  const roles = await roleDirectory();
  const rows = await listPayslips(viewer, { month, market });
  return {
    title: `Payroll ${formatMonthKey(month)}`,
    columns: [
      { key: "payslipCode", label: "Payslip" },
      { key: "employeeCode", label: "Code" },
      { key: "name", label: "Employee" },
      { key: "role", label: "Role" },
      { key: "market", label: "Calendar" },
      { key: "daysInMonth", label: "Days", format: "number" },
      { key: "payableDays", label: "Payable days", format: "number" },
      { key: "lopDays", label: "LOP days", format: "number" },
      { key: "grossSalary", label: "Monthly gross", format: "currency" },
      { key: "lopDeduction", label: "Loss of pay", format: "currency" },
      { key: "earnedGross", label: "Earned gross", format: "currency" },
      { key: "bonus", label: "Bonus", format: "currency" },
      { key: "totalDeductions", label: "Deductions", format: "currency" },
      { key: "netPay", label: "Net pay", format: "currency" },
      { key: "status", label: "Status" },
    ],
    rows: rows.map((r) => ({
      ...r,
      employeeCode: r.user?.employeeCode ?? "",
      name: r.user?.name ?? "",
      role: roles.label(r.user?.role),
      market: MARKETS.label(marketOfPerson(r.user)),
      status: r.status === "paid" ? "Paid" : "Draft",
    })),
  };
}

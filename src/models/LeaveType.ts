import { LEAVE_ACCRUALS, TONES } from "@/lib/constants";
import { createModel, createSchema, enumField, type DocOf } from "./base";

/**
 * A leave type and its rules, configured by HR/Admin (Requirement doc: "Leave entitlements should be configurable by HR").
 * `key` never changes once created, so leave requests keep pointing at the right type after renames.
 */
const leaveTypeSchema = createSchema({
  key: { type: String, required: true, unique: true, lowercase: true, trim: true },
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  name: { type: String, required: true, trim: true },
  description: { type: String, trim: true },
  tone: enumField(TONES, { default: "blue" }),
  /** Paid leave keeps full pay; unpaid (LWP-style) is loss of pay in payroll. */
  paid: { type: Boolean, default: true },
  /** Days per year; null = no limit. */
  quota: { type: Number, default: null, min: 0 },
  /** "yearly" = full quota on 1 Jan · "monthly" = quota ÷ 12 earned each month. */
  accrual: enumField(LEAVE_ACCRUALS.values, { default: "yearly" }),
  /** Unused days that move into next year (0 = none). */
  carryForwardMax: { type: Number, default: 0, min: 0 },
  allowHalfDay: { type: Boolean, default: true },
  /** Apply at least this many days before the leave starts (0 = same day is fine). */
  minNoticeDays: { type: Number, default: 0, min: 0 },
  /** How many days in the past an employee may apply for (e.g. sick leave afterwards). */
  backdateDays: { type: Number, default: 30, min: 0 },
  /** Longest single request in days (0 = no limit). */
  maxConsecutiveDays: { type: Number, default: 0, min: 0 },
  /** Count weekly offs and holidays inside the dates ("sandwich rule"). */
  includeOffDays: { type: Boolean, default: false },
  active: { type: Boolean, default: true },
  order: { type: Number, default: 0 },
});

export const LeaveType = createModel("LeaveType", leaveTypeSchema);
export type LeaveTypeDoc = DocOf<typeof leaveTypeSchema>;

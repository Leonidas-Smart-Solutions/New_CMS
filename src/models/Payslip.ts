import { PAYSLIP_STATUSES } from "@/lib/constants";
import { createModel, createSchema, enumField, ref, Schema, type DocOf } from "./base";

/**
 * One employee's pay for one month ("YYYY-MM"). Amounts are a snapshot taken when the
 * payslip was generated, so later salary changes don't rewrite history.
 */
const payslipSchema = createSchema({
  payslipCode: { type: String, required: true, unique: true },
  user: ref("User", true),
  month: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
  status: enumField(PAYSLIP_STATUSES.values, { default: "draft" }),

  // Attendance used for the calculation
  daysInMonth: { type: Number, required: true },
  payableDays: { type: Number, required: true },
  lopDays: { type: Number, required: true },
  /** Count of days per attendance status, plus weeklyOff / unmarked / upcoming. */
  attendance: Schema.Types.Mixed,

  // Full monthly structure at generation time, and what was actually earned
  structure: Schema.Types.Mixed,
  earnings: Schema.Types.Mixed,
  deductions: Schema.Types.Mixed,
  grossSalary: { type: Number, required: true },
  earnedGross: { type: Number, required: true },
  lopDeduction: { type: Number, required: true },
  totalDeductions: { type: Number, required: true },
  /** One-off additions / deductions entered by HR for this month. */
  bonus: { type: Number, default: 0, min: 0 },
  extraDeduction: { type: Number, default: 0, min: 0 },
  netPay: { type: Number, required: true },
  remarks: { type: String, trim: true },

  generatedBy: ref("User"),
  paidAt: Date,
  paidBy: ref("User"),
});
payslipSchema.index({ user: 1, month: 1 }, { unique: true });
payslipSchema.index({ month: 1, status: 1 });

export const Payslip = createModel("Payslip", payslipSchema);
export type PayslipDoc = DocOf<typeof payslipSchema>;

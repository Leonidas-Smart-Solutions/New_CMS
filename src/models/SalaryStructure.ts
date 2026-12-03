import { createModel, createSchema, ref, type DocOf } from "./base";

const amount = { type: Number, default: 0, min: 0 };

/** Current monthly salary of an employee (₹). Changes are kept in the audit log. */
const salaryStructureSchema = createSchema({
  user: ref("User", true),
  // Earnings
  basic: { type: Number, required: true, min: 0 },
  hra: amount,
  otherAllowances: amount,
  // Fixed monthly deductions
  pf: amount,
  professionalTax: amount,
  tds: amount,
  otherDeductions: amount,
  effectiveFrom: Date,
  bankAccount: { type: String, trim: true },
  updatedBy: ref("User"),
});
salaryStructureSchema.index({ user: 1 }, { unique: true });

export const SalaryStructure = createModel("SalaryStructure", salaryStructureSchema);
export type SalaryStructureDoc = DocOf<typeof salaryStructureSchema>;

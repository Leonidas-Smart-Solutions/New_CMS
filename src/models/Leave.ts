import { LEAVE_STATUSES } from "@/lib/constants";
import { createModel, createSchema, enumField, ref, type DocOf } from "./base";

/** A leave application (Requirement doc Module 3). Dates are "YYYY-MM-DD" calendar days. */
const leaveRequestSchema = createSchema({
  leaveCode: { type: String, required: true, unique: true },
  user: ref("User", true),
  /** LeaveType.key (e.g. "sick", "earned", or a type HR created). */
  type: { type: String, required: true },
  from: { type: String, required: true },
  to: { type: String, required: true },
  halfDay: { type: Boolean, default: false },
  /** Days charged (by the type's rules: working days or calendar days; half day = 0.5). */
  days: { type: Number, required: true },
  /** Whether the type was paid when applied — kept so later policy edits don't change history. */
  paid: { type: Boolean, default: true },
  reason: { type: String, required: true, trim: true },
  status: enumField(LEAVE_STATUSES.values, { default: "pending" }),
  /** Reporting manager who should decide; empty → HR handles it. */
  approver: ref("User"),
  decidedBy: ref("User"),
  decidedAt: Date,
  comment: { type: String, trim: true },
});
leaveRequestSchema.index({ user: 1, from: 1 });
leaveRequestSchema.index({ status: 1, approver: 1 });
leaveRequestSchema.index({ type: 1 });
leaveRequestSchema.index({ status: 1, from: 1 });

export const LeaveRequest = createModel("LeaveRequest", leaveRequestSchema);
export type LeaveRequestDoc = DocOf<typeof leaveRequestSchema>;

/** Manual balance change by HR (+ adds days, − removes days) for one leave type and year. */
const leaveAdjustmentSchema = createSchema({
  user: ref("User", true),
  year: { type: Number, required: true },
  type: { type: String, required: true },
  days: { type: Number, required: true },
  reason: { type: String, required: true, trim: true },
  adjustedBy: ref("User"),
});
leaveAdjustmentSchema.index({ user: 1, year: 1 });

export const LeaveAdjustment = createModel("LeaveAdjustment", leaveAdjustmentSchema);

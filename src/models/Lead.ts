import { CALL_OUTCOMES, LEAD_STATUSES, MARKETS } from "@/lib/constants";
import { createModel, createSchema, enumField, ref, type DocOf } from "./base";

const leadSchema = createSchema({
  leadCode: { type: String, required: true, unique: true },
  companyName: { type: String, required: true, trim: true },
  contactPerson: { type: String, required: true, trim: true },
  designation: { type: String, trim: true },
  phone: { type: String, required: true },
  email: { type: String, lowercase: true, trim: true },
  industry: String,
  website: String,
  location: String,
  source: { type: String, required: true },
  /** Domestic or international — decides who can see and work the lead. */
  market: enumField(MARKETS.values, { default: "domestic" }),
  status: enumField(LEAD_STATUSES.values, { default: "new" }),
  /** Status before an appointment was booked, restored if it is cancelled. */
  previousStatus: enumField(LEAD_STATUSES.values, { required: false }),
  assignedTo: ref("User"),
  assignedAt: Date,
  dealValue: Number,
  lostReason: String,
  lostNote: String,
  nextFollowUpAt: Date,
  convertedAt: Date,
  client: ref("Client"),
  remarks: String,
  /** Call tracking: every logged call, and not-connected attempts since the last connected call. */
  callAttempts: { type: Number, default: 0 },
  notConnectedCount: { type: Number, default: 0 },
  lastCallAt: Date,
  lastCallOutcome: enumField(CALL_OUTCOMES.values, { required: false }),
  createdBy: ref("User", true),
  isDeleted: { type: Boolean, default: false },
});

// Duplicate prevention at database level: one active lead per phone / email.
leadSchema.index({ phone: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });
leadSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { isDeleted: false, email: { $type: "string" } } },
);
leadSchema.index({ status: 1, assignedTo: 1, createdAt: -1 });
leadSchema.index({ createdBy: 1, createdAt: -1 });
leadSchema.index({ source: 1, createdAt: -1 });
leadSchema.index({ assignedAt: -1 });
leadSchema.index({ market: 1, status: 1 });
leadSchema.index({ convertedAt: -1 });
// Heavy-data list views: newest first, "my open leads", follow-up due, not-connected filter.
leadSchema.index({ isDeleted: 1, createdAt: -1 });
leadSchema.index({ assignedTo: 1, status: 1 });
leadSchema.index({ nextFollowUpAt: 1 });
leadSchema.index({ lastCallOutcome: 1, lastCallAt: -1 });

export const Lead = createModel("Lead", leadSchema);
export type LeadDoc = DocOf<typeof leadSchema>;

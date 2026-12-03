import { FOLLOWUP_STATUSES, FOLLOWUP_TYPES, MARKETS } from "@/lib/constants";
import { createModel, createSchema, enumField, ref, type DocOf } from "./base";

const followUpSchema = createSchema({
  followUpCode: { type: String, required: true, unique: true },
  lead: ref("Lead", true),
  /** Domestic or international (see MARKETS); copied from the lead. */
  market: enumField(MARKETS.values, { default: "domestic" }),
  assignedTo: ref("User", true),
  createdBy: ref("User", true),
  dueAt: { type: Date, required: true },
  type: enumField(FOLLOWUP_TYPES.values),
  notes: String,
  status: enumField(FOLLOWUP_STATUSES.values, { default: "pending" }),
  outcome: String,
  completedAt: Date,
  completedLate: { type: Boolean, default: false },
  reminderSent: { type: Boolean, default: false },
});
followUpSchema.index({ assignedTo: 1, status: 1, dueAt: 1 });
followUpSchema.index({ lead: 1, dueAt: -1 });
followUpSchema.index({ status: 1, dueAt: 1 });
followUpSchema.index({ createdBy: 1, dueAt: 1 });

export const FollowUp = createModel("FollowUp", followUpSchema);
export type FollowUpDoc = DocOf<typeof followUpSchema>;

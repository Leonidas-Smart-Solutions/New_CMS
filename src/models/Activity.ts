import { ACTIVITY_TYPES } from "@/lib/constants";
import { createModel, createSchema, enumField, ref, Schema, type DocOf } from "./base";

/** Interaction timeline. Always linked to the lead, so one timeline covers lead + client history. */
const activitySchema = createSchema({
  lead: ref("Lead", true),
  client: ref("Client"),
  type: enumField(ACTIVITY_TYPES.values),
  description: { type: String, required: true },
  meta: { type: Schema.Types.Mixed },
  user: ref("User", true),
  occurredAt: { type: Date, default: Date.now },
});
activitySchema.index({ lead: 1, occurredAt: -1 });
activitySchema.index({ user: 1, occurredAt: -1 });
activitySchema.index({ type: 1, occurredAt: -1 });
activitySchema.index({ occurredAt: -1 });

export const Activity = createModel("Activity", activitySchema);
export type ActivityDoc = DocOf<typeof activitySchema>;

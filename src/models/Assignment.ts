import { createModel, createSchema, ref, type DocOf } from "./base";

const assignmentSchema = createSchema({
  lead: ref("Lead", true),
  fromUser: ref("User"),
  toUser: ref("User", true),
  assignedBy: ref("User", true),
  assignedAt: { type: Date, default: Date.now },
  reason: String,
});
assignmentSchema.index({ lead: 1, assignedAt: -1 });
assignmentSchema.index({ toUser: 1, assignedAt: -1 });

export const Assignment = createModel("Assignment", assignmentSchema);
export type AssignmentDoc = DocOf<typeof assignmentSchema>;

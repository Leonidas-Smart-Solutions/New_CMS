import { AUDIT_ACTIONS } from "@/lib/constants";
import { createModel, createSchema, enumField, ref, Schema, type DocOf } from "./base";

const auditLogSchema = createSchema({
  user: ref("User"),
  action: enumField(AUDIT_ACTIONS.values),
  entity: { type: String, required: true },
  entityId: Schema.Types.ObjectId,
  entityCode: String,
  changes: Schema.Types.Mixed,
  ip: String,
});
auditLogSchema.index({ entity: 1, entityId: 1, createdAt: -1 });
auditLogSchema.index({ user: 1, createdAt: -1 });
auditLogSchema.index({ createdAt: -1 });

export const AuditLog = createModel("AuditLog", auditLogSchema);
export type AuditLogDoc = DocOf<typeof auditLogSchema>;

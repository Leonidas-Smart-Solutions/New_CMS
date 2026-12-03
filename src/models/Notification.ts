import { NOTIFICATION_TYPES } from "@/lib/constants";
import { createModel, createSchema, enumField, ref, type DocOf } from "./base";

const notificationSchema = createSchema({
  user: ref("User", true),
  type: enumField(NOTIFICATION_TYPES.values),
  title: { type: String, required: true },
  message: { type: String, required: true },
  link: String,
  isRead: { type: Boolean, default: false },
  /** Prevents the same reminder being created twice (e.g. "appt:<id>:60"). */
  dedupeKey: String,
});
notificationSchema.index({ user: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } });
// Kept forever (full history on the Notifications page) — the old 90-day expiry index is dropped at startup.
notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, type: 1, createdAt: -1 });

export const Notification = createModel("Notification", notificationSchema);
export type NotificationDoc = DocOf<typeof notificationSchema>;

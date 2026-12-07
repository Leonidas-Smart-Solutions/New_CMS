import { createModel, createSchema, enumField, ref, type DocOf } from "./base";

export const EMAIL_STATUSES = ["queued", "sending", "sent", "failed", "cancelled"] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number];

/**
 * One row per email sent from the CRM through the company mailbox. It is both the send log
 * (who emailed which lead, when, and whether it worked) and the bulk queue: bulk sends start
 * as "queued" and the queue worker sends them one at a time (services/email-send.service.ts).
 */
const emailMessageSchema = createSchema({
  lead: ref("Lead", true),
  to: { type: String, required: true, lowercase: true, trim: true },
  toName: { type: String },
  subject: { type: String, required: true },
  body: { type: String, required: true },
  attachBrochure: { type: Boolean, default: false },
  /** Files attached while writing this email (StoredFile rows, sent after the brochure). */
  attachments: [ref("StoredFile")],
  status: enumField(EMAIL_STATUSES, { default: "queued" }),
  /** Bulk batch id (null for a single send from the lead page). */
  batch: { type: String, default: null },
  /** Who sent / queued it (their name signs the email; replies are also sent to them via Reply-To). */
  createdBy: ref("User", true),
  attempts: { type: Number, default: 0 },
  error: { type: String, default: null },
  messageId: { type: String },
  savedToSent: { type: Boolean, default: false },
  startedAt: { type: Date },
  sentAt: { type: Date },
});
emailMessageSchema.index({ status: 1, createdAt: 1 });
emailMessageSchema.index({ lead: 1, status: 1 });
emailMessageSchema.index({ batch: 1, status: 1 });
emailMessageSchema.index({ status: 1, sentAt: -1 });
emailMessageSchema.index({ attachments: 1 });

export const EmailMessage = createModel("EmailMessage", emailMessageSchema);
export type EmailMessageDoc = DocOf<typeof emailMessageSchema>;

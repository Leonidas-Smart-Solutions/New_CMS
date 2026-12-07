import { createModel, createSchema, ref } from "./base";

/**
 * Small files the app keeps in the database, by key:
 *  - "email_brochure": the brochure admins upload in Settings, attachable to any outreach email.
 *  - "attachment:<id>": a file attached to an email while writing it (temporary: removed once no
 *    email waiting to be sent needs it — see cleanupAttachments in services/email-send.service.ts).
 * Kept out of Setting so the bytes aren't loaded whenever settings are read.
 */
const storedFileSchema = createSchema({
  key: { type: String, required: true, unique: true },
  filename: { type: String, required: true },
  contentType: { type: String, required: true },
  size: { type: Number, required: true },
  data: { type: Buffer, required: true },
  createdBy: ref("User"),
  temporary: { type: Boolean, default: false },
});
storedFileSchema.index({ temporary: 1, createdAt: 1 });

export const StoredFile = createModel("StoredFile", storedFileSchema);

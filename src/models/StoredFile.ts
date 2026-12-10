import { createModel, createSchema, ref } from "./base";

/**
 * Files used by email sending, by key:
 *  - "library:<id>": a shared file (brochure, price list…) a manager uploaded once for everyone to attach.
 *    ("email_brochure" is the old single brochure; it moves into the library on first use.)
 *  - "attachment:<id>": a file attached to an email while writing it (temporary: removed once no
 *    email waiting to be sent needs it — see cleanupAttachments in services/email-send.service.ts).
 * The bytes live in Cloudinary (lib/storage.ts); `storageId` points at them. Rows from before that
 * move still carry the bytes in `data`.
 */
const storedFileSchema = createSchema({
  key: { type: String, required: true, unique: true },
  filename: { type: String, required: true },
  contentType: { type: String, required: true },
  size: { type: Number, required: true },
  storageId: { type: String },
  /** Legacy: bytes kept in the database before files moved to Cloudinary. */
  data: { type: Buffer, select: false },
  createdBy: ref("User"),
  temporary: { type: Boolean, default: false },
  /** In the shared library (Leads → email: everyone can attach it; managers add / remove). */
  library: { type: Boolean, default: false },
  /** Display name in the library, e.g. "Company brochure 2026". */
  title: { type: String, trim: true },
  /** Ticked by default when someone writes an email. */
  isDefault: { type: Boolean, default: false },
});
storedFileSchema.index({ temporary: 1, createdAt: 1 });
storedFileSchema.index({ library: 1, title: 1 });

export const StoredFile = createModel("StoredFile", storedFileSchema);

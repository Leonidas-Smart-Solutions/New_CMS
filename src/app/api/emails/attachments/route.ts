import { readForm, route } from "@/lib/api";
import { BROCHURE_MAX_BYTES, uploadAttachment } from "@/services/email-send.service";

/** POST multipart (file) → stores a file to attach to an email being written; returns { id, filename, size }. */
export const POST = route({ permission: "leads.sendEmail" }, async ({ req, user }) => {
  const form = await readForm(req, BROCHURE_MAX_BYTES);
  const file = form.get("file");
  return uploadAttachment(user, file instanceof File ? file : null);
});

import { readForm, route } from "@/lib/api";
import { BROCHURE_MAX_BYTES, deleteBrochure, saveBrochure } from "@/services/email-send.service";

/** POST multipart (file) → replaces the brochure attached to outreach emails. */
export const POST = route({ permission: "settings.manage" }, async ({ req, user }) => {
  const form = await readForm(req, BROCHURE_MAX_BYTES);
  const file = form.get("file");
  return saveBrochure(user, file instanceof File ? file : null);
});

/** DELETE → removes the brochure. */
export const DELETE = route({ permission: "settings.manage" }, async ({ user }) => deleteBrochure(user));

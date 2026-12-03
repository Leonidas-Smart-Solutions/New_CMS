import { readJson, route } from "@/lib/api";
import { findDuplicate } from "@/services/lead.service";

/** Inline duplicate warning while typing a phone/email (Application Flows §D2). */
export const POST = route({ permission: "leads.create" }, async ({ req, user }) => {
  const body = (await readJson(req)) as { phone?: string; email?: string; excludeId?: string };
  return findDuplicate(user, { phone: body.phone, email: body.email }, body.excludeId);
});

import { readForm, route } from "@/lib/api";
import { IMPORT_MAX_BYTES } from "@/lib/constants";
import { fileResponse } from "@/lib/excel";
import { importLeads, importTemplate } from "@/services/import.service";

/** GET → blank template. POST multipart (file, commit=true|false) → preview or import. */
export const GET = route({ permission: "leads.import" }, async () => fileResponse(await importTemplate(), "lead-import-template.xlsx"));

export const POST = route({ permission: "leads.import" }, async ({ req, user }) => {
  const form = await readForm(req, IMPORT_MAX_BYTES);
  const file = form.get("file");
  return importLeads(user, file instanceof File ? file : null, form.get("commit") === "true", String(form.get("market") ?? ""));
});

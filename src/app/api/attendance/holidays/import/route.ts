import { readForm, route } from "@/lib/api";
import { IMPORT_MAX_BYTES } from "@/lib/constants";
import { fileResponse } from "@/lib/excel";
import { holidayTemplate, importHolidays } from "@/services/attendance-config.service";

/** GET → holiday template (.xlsx). POST multipart `file` (+ optional `market`) → imports the holiday list. */
export const GET = route({ permission: "attendance.manage" }, async () => fileResponse(await holidayTemplate(), "holiday-import-template.xlsx"));

export const POST = route({ permission: "attendance.manage" }, async ({ req, user }) => {
  const form = await readForm(req, IMPORT_MAX_BYTES);
  const file = form.get("file");
  return importHolidays(user, file instanceof File ? file : null, String(form.get("market") ?? new URL(req.url).searchParams.get("market") ?? ""));
});

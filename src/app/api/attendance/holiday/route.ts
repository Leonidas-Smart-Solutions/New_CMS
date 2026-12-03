import { readJson, route } from "@/lib/api";
import { badRequest } from "@/lib/errors";
import { deleteHoliday, saveHoliday } from "@/services/attendance-config.service";

/** Body: { day, name } — adds (or renames) a company holiday. */
export const POST = route({ permission: "attendance.manage" }, async ({ req, user }) => saveHoliday(user, await readJson(req)));

/** ?id=<holidayId> — removes a holiday from the calendar. */
export const DELETE = route({ permission: "attendance.manage" }, async ({ req, user }) => {
  const id = req.nextUrl.searchParams.get("id");
  if (!id) throw badRequest("Holiday id is required");
  return deleteHoliday(user, id);
});

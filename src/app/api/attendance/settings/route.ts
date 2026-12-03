import { readJson, route } from "@/lib/api";
import { getAttendanceRules, saveAttendanceRules } from "@/services/attendance-config.service";

/** ?market=international → that calendar; default the signed-in user's own calendar. */
export const GET = route({ permission: "attendance.self" }, async ({ req, user }) => {
  const m = req.nextUrl.searchParams.get("market");
  return getAttendanceRules(m === "international" || m === "domestic" ? m : user.calendar);
});

/** Body: { market: "domestic"|"international", weeklyOff: number[], officeStart: "HH:MM", lateGraceMinutes, halfDayHours } */
export const PUT = route({ permission: "attendance.manage" }, async ({ req, user }) => saveAttendanceRules(user, await readJson(req)));

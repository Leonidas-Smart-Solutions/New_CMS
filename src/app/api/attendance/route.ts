import { readJson, route } from "@/lib/api";
import { checkInOut, markAttendance } from "@/services/attendance.service";

/** Body: { action: "in" | "out" } — the signed-in employee checks in or out. */
export const POST = route({ permission: "attendance.self" }, async ({ req, user }) => checkInOut(user, await readJson(req)));

/** HR/Admin marks or corrects one employee's day. Body: { user, day, status, checkIn?, checkOut?, remarks? } */
export const PUT = route({ permission: "attendance.manage" }, async ({ req, user }) => markAttendance(user, await readJson(req)));

import { readJson, route } from "@/lib/api";
import { fillUnmarked } from "@/services/attendance.service";

/** Body: { user, month, status } — fills an employee's unmarked past working days. */
export const POST = route({ permission: "attendance.manage" }, async ({ req, user }) => fillUnmarked(user, await readJson(req)));

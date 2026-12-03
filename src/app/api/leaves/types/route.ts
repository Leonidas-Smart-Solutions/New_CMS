import { readJson, route } from "@/lib/api";
import { listLeaveTypes, saveLeaveType } from "@/services/leave.service";

/** The leave policy: every leave type and its rules (everyone can read it). */
export const GET = route({ permission: "leave.self" }, async () => listLeaveTypes());

/** HR/Admin adds a leave type. */
export const POST = route({ permission: "leave.manage" }, async ({ req, user }) => saveLeaveType(user, null, await readJson(req)));

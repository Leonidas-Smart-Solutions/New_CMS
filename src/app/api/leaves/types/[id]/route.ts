import { readJson, route } from "@/lib/api";
import { deleteLeaveType, saveLeaveType } from "@/services/leave.service";

type P = { id: string };

/** HR/Admin edits a leave type (rules, name, active/inactive). */
export const PATCH = route<P>({ permission: "leave.manage" }, async ({ req, user, params }) => saveLeaveType(user, params.id, await readJson(req)));

/** Deletes a never-used leave type (used ones can only be deactivated). */
export const DELETE = route<P>({ permission: "leave.manage" }, async ({ user, params }) => deleteLeaveType(user, params.id));

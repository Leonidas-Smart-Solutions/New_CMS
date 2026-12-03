import { readJson, route } from "@/lib/api";
import { forbidden } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { cancelLeave, decideLeave } from "@/services/leave.service";

/** Body: { action: "approve" | "reject" | "cancel", comment? } */
export const PATCH = route<{ id: string }>({ permission: "leave.self" }, async ({ req, user, params }) => {
  const body = (await readJson(req)) as { action?: string; comment?: string };
  if (body.action === "cancel") return cancelLeave(user, params.id, body);
  if (!can(user, "leave.approve")) throw forbidden();
  return decideLeave(user, params.id, { decision: body.action, comment: body.comment });
});

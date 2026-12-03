import { readJson, route } from "@/lib/api";
import { updateFollowUp } from "@/services/followup.service";

/** Body: { action: "complete" | "reschedule" | "cancel", ... } */
export const PATCH = route<{ id: string }>({ permission: "followups.view" }, async ({ req, user, params }) =>
  updateFollowUp(user, params.id, await readJson(req)),
);

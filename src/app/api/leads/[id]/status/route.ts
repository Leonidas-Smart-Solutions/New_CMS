import { readJson, route } from "@/lib/api";
import { changeStatus } from "@/services/lead.service";

export const PATCH = route<{ id: string }>({ permission: "leads.edit" }, async ({ req, user, params }) =>
  changeStatus(user, params.id, await readJson(req)),
);

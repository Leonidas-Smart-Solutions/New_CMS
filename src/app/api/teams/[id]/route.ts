import { readJson, route } from "@/lib/api";
import { saveTeam } from "@/services/user.service";

export const PATCH = route<{ id: string }>({ permission: "employees.manage" }, async ({ req, user, params }) =>
  saveTeam(user, params.id, await readJson(req)),
);

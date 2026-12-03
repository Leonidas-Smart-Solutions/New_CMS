import { readJson, route } from "@/lib/api";
import { setUserActive } from "@/services/user.service";

export const PATCH = route<{ id: string }>({ permission: "employees.manage" }, async ({ req, user, params }) =>
  setUserActive(user, params.id, await readJson(req)),
);

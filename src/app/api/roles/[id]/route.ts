import { readJson, route } from "@/lib/api";
import { deleteRole, saveRole } from "@/services/role.service";

export const PATCH = route<{ id: string }>({ permission: "roles.manage" }, async ({ req, user, params }) =>
  saveRole(user, params.id, await readJson(req)),
);

export const DELETE = route<{ id: string }>({ permission: "roles.manage" }, async ({ user, params }) => deleteRole(user, params.id));

import { readJson, route } from "@/lib/api";
import { listRoles, saveRole } from "@/services/role.service";

export const GET = route({ permission: "roles.manage" }, async () => listRoles());

export const POST = route({ permission: "roles.manage" }, async ({ req, user }) => saveRole(user, null, await readJson(req)));

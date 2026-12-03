import { readJson, readQuery, route } from "@/lib/api";
import { createUser, listUsers } from "@/services/user.service";

export const GET = route({ permission: "employees.view" }, async ({ req, user }) => listUsers(user, readQuery(req)));

export const POST = route({ permission: "employees.manage" }, async ({ req, user }) => createUser(user, await readJson(req)));

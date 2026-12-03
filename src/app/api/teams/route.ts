import { readJson, route } from "@/lib/api";
import { listTeams, saveTeam } from "@/services/user.service";

export const GET = route({ permission: "employees.view" }, async ({ user }) => listTeams(user));

export const POST = route({ permission: "employees.manage" }, async ({ req, user }) => saveTeam(user, null, await readJson(req)));

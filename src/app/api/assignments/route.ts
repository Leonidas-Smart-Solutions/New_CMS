import { readJson, route } from "@/lib/api";
import { assignLeads } from "@/services/assignment.service";

export const POST = route({ permission: "leads.assign" }, async ({ req, user }) => assignLeads(user, await readJson(req)));

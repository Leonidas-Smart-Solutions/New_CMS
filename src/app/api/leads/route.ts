import { readJson, readQuery, route } from "@/lib/api";
import { createLead, listLeads } from "@/services/lead.service";

export const GET = route({ permission: "leads.view" }, async ({ req, user }) => listLeads(user, readQuery(req)));

export const POST = route({ permission: "leads.create" }, async ({ req, user }) => createLead(user, await readJson(req)));

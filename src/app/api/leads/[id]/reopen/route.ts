import { readJson, route } from "@/lib/api";
import { reopenLead } from "@/services/lead.service";

export const POST = route<{ id: string }>({ permission: "leads.reopen" }, async ({ req, user, params }) =>
  reopenLead(user, params.id, await readJson(req)),
);

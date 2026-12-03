import { readJson, route } from "@/lib/api";
import { convertLead } from "@/services/client.service";

export const POST = route<{ id: string }>({ permission: "leads.convert" }, async ({ req, user, params }) =>
  convertLead(user, params.id, await readJson(req)),
);

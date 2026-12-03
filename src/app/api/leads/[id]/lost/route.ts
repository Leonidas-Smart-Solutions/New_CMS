import { readJson, route } from "@/lib/api";
import { markLost } from "@/services/lead.service";

export const POST = route<{ id: string }>({ permission: "leads.markLost" }, async ({ req, user, params }) =>
  markLost(user, params.id, await readJson(req)),
);

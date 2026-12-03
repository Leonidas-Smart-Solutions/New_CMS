import { readJson, route } from "@/lib/api";
import { deleteLead, getLead, updateLead } from "@/services/lead.service";

type P = { id: string };

export const GET = route<P>({ permission: "leads.view" }, async ({ user, params }) => getLead(user, params.id));

export const PATCH = route<P>({ permission: "leads.edit" }, async ({ req, user, params }) =>
  updateLead(user, params.id, await readJson(req)),
);

export const DELETE = route<P>({ permission: "leads.delete" }, async ({ user, params }) => deleteLead(user, params.id));

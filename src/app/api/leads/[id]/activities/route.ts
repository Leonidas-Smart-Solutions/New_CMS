import { readJson, route } from "@/lib/api";
import { listActivities } from "@/services/activity.service";
import { getLead, logInteraction } from "@/services/lead.service";

type P = { id: string };

export const GET = route<P>({ permission: "leads.view" }, async ({ req, user, params }) => {
  await getLead(user, params.id); // access check
  return listActivities(params.id, req.nextUrl.searchParams.get("type") ?? undefined);
});

export const POST = route<P>({ permission: "leads.edit" }, async ({ req, user, params }) =>
  logInteraction(user, params.id, await readJson(req)),
);

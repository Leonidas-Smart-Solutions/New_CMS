import { readJson, route } from "@/lib/api";
import { getClient, updateClient } from "@/services/client.service";

type P = { id: string };

export const GET = route<P>({ permission: "clients.view" }, async ({ user, params }) => getClient(user, params.id));

export const PATCH = route<P>({ permission: "clients.edit" }, async ({ req, user, params }) =>
  updateClient(user, params.id, await readJson(req)),
);

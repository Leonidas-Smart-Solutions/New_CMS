import { readQuery, route } from "@/lib/api";
import { listClients } from "@/services/client.service";

export const GET = route({ permission: "clients.view" }, async ({ req, user }) => listClients(user, readQuery(req)));

import { route } from "@/lib/api";
import { leadOptions } from "@/services/lead.service";

export const GET = route({ permission: "leads.view" }, async ({ req, user }) =>
  leadOptions(user, req.nextUrl.searchParams.get("q") ?? undefined),
);

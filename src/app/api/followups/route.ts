import { readJson, readQuery, route } from "@/lib/api";
import { createFollowUp, listFollowUps } from "@/services/followup.service";

export const GET = route({ permission: "followups.view" }, async ({ req, user }) => listFollowUps(user, readQuery(req)));

export const POST = route({ permission: "followups.view" }, async ({ req, user }) => createFollowUp(user, await readJson(req)));

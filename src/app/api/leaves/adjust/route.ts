import { readJson, route } from "@/lib/api";
import { adjustBalance } from "@/services/leave.service";

/** Body: { user, type, direction: "add" | "deduct", days, year, reason } */
export const POST = route({ permission: "leave.manage" }, async ({ req, user }) => adjustBalance(user, await readJson(req)));

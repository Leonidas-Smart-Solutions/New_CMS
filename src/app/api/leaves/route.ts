import { readJson, route } from "@/lib/api";
import { applyLeave, listMyLeaves } from "@/services/leave.service";

/** ?year=2026 → the signed-in employee's leave history. */
export const GET = route({ permission: "leave.self" }, async ({ req, user }) =>
  listMyLeaves(user, Number(req.nextUrl.searchParams.get("year")) || new Date().getFullYear()),
);

/** Body: { type, from, to, halfDay?, reason } — apply for leave. */
export const POST = route({ permission: "leave.self" }, async ({ req, user }) => applyLeave(user, await readJson(req)));

import { readJson, route } from "@/lib/api";
import { ownedWork, updateUser } from "@/services/user.service";

type P = { id: string };

/** What the employee owns (shown before deactivation). */
export const GET = route<P>({ permission: "employees.manage" }, async ({ params }) => ownedWork(params.id));

export const PATCH = route<P>({ permission: "employees.manage" }, async ({ req, user, params }) =>
  updateUser(user, params.id, await readJson(req)),
);

import { route } from "@/lib/api";
import { isPermission } from "@/lib/permissions";
import { userOptions } from "@/services/user.service";

/** Active employees for dropdowns, by what their role allows: /api/users/options?can=leads.receive,followups.receive */
export const GET = route({}, async ({ req, user }) => {
  const wanted = (req.nextUrl.searchParams.get("can") ?? "leads.receive").split(",").filter(isPermission);
  return wanted.length ? userOptions(user, ...wanted) : [];
});

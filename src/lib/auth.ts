import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Types } from "mongoose";
import { connectDB } from "./db";
import { SESSION_COOKIE, verifySession } from "./session";
import { can, homeFor, type Permission } from "./permissions";
import { calendarOf, marketsOf, type DataScope, type Market, type Role, type WorkMarket } from "./constants";
import { User } from "@/models";
import { getRole } from "@/services/role.service";

export type SessionUser = {
  _id: Types.ObjectId;
  id: string;
  name: string;
  email: string;
  role: Role;
  /** Display name of the role. */
  roleName: string;
  /** Permission keys from the role (empty if the role was deleted or is unknown). */
  permissions: readonly string[];
  /** Whose records they see: everyone, their team, or only their own. */
  scope: DataScope;
  team: Types.ObjectId | null;
  /** Domestic, international or both. */
  workMarket: WorkMarket;
  /** The markets whose leads, clients, follow-ups and appointments they see. */
  markets: Market[];
  /** Their own work calendar (weekly offs, timings, holidays) and HR team. */
  calendar: Market;
  mustChangePassword: boolean;
};

/**
 * The signed-in user, loaded fresh from the DB once per request (so role and permission changes and
 * deactivation take effect immediately). Returns null when not signed in.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = await verifySession(token);
  if (!session) return null;

  await connectDB();
  const user = await User.findById(session.sub).lean();
  if (!user || !user.isActive) return null;
  // Signed out everywhere after a password change/reset or deactivation.
  if ((session.ver ?? 0) !== (user.sessionVersion ?? 0)) return null;
  const role = await getRole(user.role);

  return {
    _id: user._id,
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    roleName: role?.name ?? user.role,
    permissions: role?.permissions ?? [],
    scope: role?.scope ?? "own",
    team: user.team ?? null,
    workMarket: (user.workMarket as WorkMarket) ?? "both",
    markets: marketsOf(user.workMarket),
    calendar: calendarOf(user),
    mustChangePassword: !!user.mustChangePassword,
  };
});

/**
 * For pages: redirect to login when signed out, to the password page when a password change
 * is required, and to the dashboard when the role lacks the permission.
 */
export async function requireUser(permission?: Permission) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/profile?force=1");
  if (permission && !can(user, permission)) redirect(`${homeFor(user)}?denied=1`);
  return user;
}

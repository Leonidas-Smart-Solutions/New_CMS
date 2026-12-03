import "server-only";
import type { Types } from "mongoose";
import type { SessionUser } from "@/lib/auth";
import { can, type Permission } from "@/lib/permissions";
import { MARKETS, type Market } from "@/lib/constants";
import { notFound } from "@/lib/errors";
import { User } from "@/models";
import { roleKeysWith } from "./role.service";

type Filter = Record<string, unknown>;

/** IDs of every user in a team (including its manager). */
export async function teamMemberIds(teamId: Types.ObjectId | null): Promise<Types.ObjectId[]> {
  if (!teamId) return [];
  return User.find({ team: teamId }).distinct("_id");
}

/**
 * Record-level visibility (Technical Design §3):
 * by the role's data scope: "all" → everything · "team" → records owned by anyone in their team · "own" → own records.
 * `ownerFields` are the fields that make someone an owner, e.g. ["assignedTo", "createdBy"].
 */
export async function ownerScope(user: SessionUser, ownerFields: string[]): Promise<Filter> {
  if (user.scope === "all") return {};
  const owners = user.scope === "team" ? { $in: [...(await teamMemberIds(user.team)), user._id] } : user._id;
  return { $or: ownerFields.map((field) => ({ [field]: owners })) };
}

export const SCOPE_FIELDS = {
  lead: ["assignedTo", "createdBy"],
  followUp: ["assignedTo", "createdBy"],
  appointment: ["assignedBdr", "bookedBy"],
  client: ["accountManager", "createdBy"],
} as const;

/**
 * Records in these markets. Records saved before markets existed have no value and count as domestic,
 * so domestic is "anything not international".
 */
export function marketFilter(markets: readonly Market[], field = "market"): Filter {
  const both = markets.includes("domestic") && markets.includes("international");
  if (both) return {};
  if (!markets.length) return { [field]: { $in: [] } };
  return markets[0] === "international" ? { [field]: "international" } : { [field]: { $ne: "international" } };
}

/** The user's markets, narrowed to one when a valid ?market= filter is picked. */
export function marketsFor(user: SessionUser, pick?: string | null): Market[] {
  return pick && MARKETS.values.includes(pick as Market) ? user.markets.filter((m) => m === pick) : user.markets;
}

/** People who work in a market (accounts without a setting work in both). */
export const workersIn = (market: Market): Filter => ({ workMarket: { $ne: market === "domestic" ? "international" : "domestic" } });

/** People who share at least one market with these markets. */
export function workersInAny(markets: readonly Market[]): Filter {
  return markets.length === 1 ? workersIn(markets[0]) : {};
}

/**
 * Everything a user may see of an entity: owner scope (all / team / own) and their markets.
 * `pick` narrows to one market (the list filter); it never widens past the user's own markets.
 */
export async function scopeFor(user: SessionUser, entity: keyof typeof SCOPE_FIELDS, pick?: string | null): Promise<Filter> {
  return { ...(await ownerScope(user, [...SCOPE_FIELDS[entity]])), ...marketFilter(marketsFor(user, pick)) };
}

/**
 * Employees on a market's work calendar (and so under that market's HR). Mirrors calendarOf():
 * single-market people follow their market, "Both" people their chosen calendar, older accounts domestic.
 */
export function calendarFilter(markets: readonly Market[]): Filter {
  if (markets.length !== 1) return markets.length ? {} : { _id: { $in: [] } };
  const intl = { $or: [{ workMarket: "international" }, { workMarket: { $nin: ["domestic", "international"] }, calendar: "international" }] };
  return markets[0] === "international" ? intl : { $nor: [intl] };
}

/**
 * Whose HR records (attendance, leave, salary, payslips) the viewer may see:
 * without the permission → only themselves; otherwise by data scope (all → everyone, team → team + self),
 * limited to employees on the viewer's market calendar(s). `pick` narrows to one market (list filter).
 * null = everyone.
 */
export async function peopleInScope(user: SessionUser, permission: Permission, pick?: string | null): Promise<Types.ObjectId[] | null> {
  if (!can(user, permission)) return [user._id];
  if (user.scope === "own") return [user._id];
  const markets = marketsFor(user, pick);
  const byMarket = markets.length === 2 ? null : calendarFilter(markets);
  if (user.scope === "team") {
    const team = [...(await teamMemberIds(user.team)), user._id];
    return byMarket ? User.find({ _id: { $in: team }, ...byMarket }).distinct("_id").then((ids) => withSelf(ids, user, pick)) : team;
  }
  return byMarket ? withSelf(await User.find(byMarket).distinct("_id"), user, pick) : null;
}

/** HR always sees their own record (unless they filtered to the other market). */
function withSelf(ids: Types.ObjectId[], user: SessionUser, pick?: string | null) {
  const include = !pick || pick === user.calendar;
  return include && !ids.some((id) => String(id) === user.id) ? [...ids, user._id] : ids;
}

/** Throws 404 unless the employee is someone the viewer may handle for this HR permission. */
export async function assertPersonInScope(user: SessionUser, permission: Permission, employeeId: string) {
  const ids = await peopleInScope(user, permission);
  if (ids && !ids.some((id) => String(id) === employeeId)) throw notFound("Employee");
}

/** Mongo filter on a user-reference field built from peopleInScope(). */
export const peopleFilter = (ids: Types.ObjectId[] | null, field = "user"): Filter => (ids ? { [field]: { $in: ids } } : {});

/**
 * People the user may hand work to: active, in a role that can be given work, in their team unless their
 * scope is "all", and working in the record's market (or, with no market given, in one of the user's markets).
 */
export async function assignableUserFilter(user: SessionUser, market?: Market): Promise<Filter> {
  const base = {
    isActive: true,
    role: { $in: await roleKeysWith("leads.receive", "followups.receive", "clients.own", "appointments.attend") },
    ...(market ? workersIn(market) : workersInAny(user.markets)),
  };
  return user.scope === "all" ? base : { ...base, team: user.team };
}

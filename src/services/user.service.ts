import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { Types } from "mongoose";
import type { SessionUser } from "@/lib/auth";
import { CLOSED_LEAD_STATUSES, type Role, ACTIVE_APPOINTMENT_STATUSES, MARKETS, WORK_MARKETS, calendarOf, marketsOf, type Market, type WorkMarket } from "@/lib/constants";
import { can, mayManageRole, type Permission } from "@/lib/permissions";
import { badRequest, conflict, forbidden, notFound } from "@/lib/errors";
import { listOptions, param, textSearch, type Paginated, type SearchParams } from "@/lib/query";
import { serialize } from "@/lib/serialize";
import { optionalObjectId, optionalPhone, optionalText, parse, password, personName, requiredText } from "@/lib/validation";
import { withTransaction } from "@/lib/db";
import { Appointment, Client, FollowUp, Lead, Team, User, nextCode } from "@/models";
import { audit, diff } from "./audit.service";
import { hashPassword } from "./auth.service";
import { notify } from "./notification.service";
import { assignLeads } from "./assignment.service";
import { getRole, roleKeysWith } from "./role.service";
import { calendarFilter, marketFilter, workersIn, workersInAny } from "./scope";

export type UserRow = {
  _id: string;
  employeeCode: string;
  name: string;
  email: string;
  phone?: string;
  designation?: string;
  role: Role;
  workMarket?: WorkMarket;
  calendar?: Market;
  isActive: boolean;
  lastLoginAt?: string;
  team?: { _id: string; name: string } | null;
};

export async function listUsers(viewer: SessionUser, params: SearchParams): Promise<Paginated<UserRow>> {
  const { page, limit } = listOptions(params);
  const filter: Record<string, unknown> = {
    ...(viewer.scope !== "all" ? { team: viewer.team } : {}),
    ...textSearch(param(params, "q"), ["name", "email", "employeeCode"]),
    // Domestic HR / managers see the domestic workforce, international the international one.
    $and: [calendarFilter(viewer.markets)],
  };
  const role = param(params, "role");
  if (role) filter.role = role;
  const team = param(params, "team");
  if (team && viewer.scope === "all") filter.team = team;
  const status = param(params, "status");
  if (status) filter.isActive = status === "active";
  const market = param(params, "market");
  if (market && WORK_MARKETS.values.includes(market as WorkMarket)) {
    // "Domestic" lists everyone who works on domestic leads (including "both"); "both" lists only those.
    (filter.$and as unknown[]).push(market === "both" ? { workMarket: { $nin: ["domestic", "international"] } } : workersIn(market as Market));
  }
  const calendar = param(params, "calendar");
  if (calendar && MARKETS.values.includes(calendar as Market)) (filter.$and as unknown[]).push(calendarFilter([calendar as Market]));

  const [rows, total] = await Promise.all([
    User.find(filter).sort({ isActive: -1, name: 1 }).skip((page - 1) * limit).limit(limit).populate("team", "name").lean(),
    User.countDocuments(filter),
  ]);
  return { data: serialize(rows) as unknown as UserRow[], total, page, limit };
}

export type UserOption = { value: string; label: string; role: Role; markets: Market[]; openLeads?: number };

/** Keeps only people who work in this market (for a lead's assignee / BDR / account manager pickers). */
export const worksIn = (market: string | null | undefined) => (o: UserOption) => o.markets.includes(market === "international" ? "international" : "domestic");

/**
 * Dropdown options of active users the viewer may pick, by what their role allows:
 * userOptions(user, "leads.receive") → people who can be assigned leads.
 * Includes each person's open-lead count to help balance work.
 */
export async function userOptions(viewer: SessionUser, ...permissions: Permission[]): Promise<UserOption[]> {
  const filter: Record<string, unknown> = { isActive: true, role: { $in: await roleKeysWith(...permissions) } };
  if (viewer.scope !== "all" && viewer.team) filter.team = viewer.team;
  Object.assign(filter, workersInAny(viewer.markets));
  const users = await User.find(filter).sort({ name: 1 }).select("name role workMarket").lean();
  const counts = await Lead.aggregate<{ _id: Types.ObjectId; n: number }>([
    { $match: { isDeleted: false, assignedTo: { $in: users.map((u) => u._id) }, status: { $nin: CLOSED_LEAD_STATUSES } } },
    { $group: { _id: "$assignedTo", n: { $sum: 1 } } },
  ]);
  const byUser = new Map(counts.map((c) => [String(c._id), c.n]));
  return users.map((u) => ({ value: String(u._id), label: u.name, role: u.role, markets: marketsOf(u.workMarket), openLeads: byUser.get(String(u._id)) ?? 0 }));
}

/** Nobody can create, change or take over an account whose role has admin powers they lack (e.g. HR → Admin). */
async function assertMayManage(actor: SessionUser, ...roles: (Role | undefined)[]) {
  for (const key of roles) {
    if (!key) continue;
    const role = await getRole(key);
    if (!role) throw badRequest("Choose a role", { role: "This role no longer exists" });
    if (!mayManageRole(actor, role)) throw forbidden(`Only someone with all of the ${role.name} role's admin powers can manage these accounts`);
  }
}

const userSchema = z.object({
  name: personName,
  email: z.email("Enter a valid email address").trim().toLowerCase(),
  phone: optionalPhone,
  designation: optionalText(100),
  role: z.string({ error: "Choose a role" }).trim().min(1, "Choose a role").max(40),
  team: optionalObjectId("Team"),
  workMarket: z.enum(WORK_MARKETS.values, "Choose Domestic, International or Both").default("both"),
  /** Work calendar for people on both markets (ignored otherwise — single-market people follow their market). */
  calendar: z.preprocess((v) => (v === "" ? undefined : v), z.enum(MARKETS.values, "Choose a work calendar").optional()),
});

/** Single-market people follow their market's calendar; "Both" people keep their pick (default domestic). */
const resolveCalendar = (workMarket: string | null | undefined, picked?: Market | null): Market =>
  workMarket === "domestic" || workMarket === "international" ? workMarket : picked ?? "domestic";

/** HR / managers only handle employees on the calendar(s) of markets they work in. */
function assertCalendarAllowed(actor: SessionUser, calendar: Market) {
  if (!actor.markets.includes(calendar)) throw forbidden(`You manage ${MARKETS.label(actor.markets[0])} employees only`);
}
async function assertMayHandle(actor: SessionUser, user: { name?: string; workMarket?: string | null; calendar?: string | null }) {
  if (!actor.markets.includes(calendarOf(user))) throw notFound("Employee");
  // Someone who also works on the other market is managed only by people who work on both.
  const other = marketsOf(user.workMarket).find((m) => !actor.markets.includes(m));
  if (other) throw forbidden(`${user.name ?? "This employee"} also works on ${MARKETS.label(other)} — ask an admin who works on both markets`);
}

/** Nobody can give anyone (themselves included) a market they don't work on. */
function assertMarketsAllowed(actor: SessionUser, workMarket: string | null | undefined) {
  const other = marketsOf(workMarket).find((m) => !actor.markets.includes(m));
  if (other) throw forbidden(`You can't give access to ${MARKETS.label(other)} — you don't work on it`);
}

/** A role locked to a market (e.g. International Admin) decides the employee's market and calendar. */
async function applyRoleMarket(roleKey: string | undefined, input: { workMarket?: WorkMarket; calendar?: Market }) {
  const market = roleKey ? (await getRole(roleKey))?.market : undefined;
  if (market) {
    input.workMarket = market;
    input.calendar = market;
  }
  return market;
}

const createUserSchema = userSchema.extend({ password });

/** Roles marked "requires a team" (e.g. BDR, Telecaller) can't be saved without one. */
async function assertTeam(roleKey: string, team: unknown) {
  if (!team && (await getRole(roleKey))?.requiresTeam) throw badRequest("Team is required for this role", { team: "Team is required for this role" });
}

/**
 * Someone whose role can lead a team becomes their team's manager. They stop being manager of any
 * other team, and of every team once their role can no longer lead one (leave then goes to HR).
 */
async function linkTeamManager(user: { _id: Types.ObjectId; role: string; team?: Types.ObjectId | null }) {
  const leads = !!(await getRole(user.role))?.permissions.includes("teams.lead");
  const keep = leads && user.team ? user.team : null;
  await Team.updateMany({ manager: user._id, ...(keep ? { _id: { $ne: keep } } : {}) }, { $unset: { manager: 1 } });
  if (keep) await Team.updateOne({ _id: keep }, { manager: user._id });
}

/** Application Flows §C2. */
export async function createUser(actor: SessionUser, body: unknown) {
  const input = parse(createUserSchema, body);
  await applyRoleMarket(input.role, input);
  input.calendar = resolveCalendar(input.workMarket, input.calendar);
  assertMarketsAllowed(actor, input.workMarket);
  assertCalendarAllowed(actor, input.calendar);
  await assertMayManage(actor, input.role);
  await assertTeam(input.role, input.team);
  if (await User.exists({ email: input.email })) throw conflict("An employee with this email already exists", { email: "Already in use" });

  const user = await User.create({
    ...input,
    employeeCode: await nextCode("employee", "EMP", undefined, 4),
    passwordHash: await hashPassword(input.password),
    mustChangePassword: true,
  });
  await linkTeamManager(user);
  await audit({ user: actor._id, action: "create", entity: "user", entityId: user._id, entityCode: user.employeeCode });
  return { _id: String(user._id), employeeCode: user.employeeCode };
}

const updateUserSchema = userSchema.extend({ workMarket: z.enum(WORK_MARKETS.values, "Choose Domestic, International or Both") }).partial();

/** What someone owns in markets outside `work` — e.g. "3 open leads, 1 client" in International. */
async function workOutside(ownerId: Types.ObjectId, work: WorkMarket | null | undefined) {
  const lost = (["domestic", "international"] as Market[]).filter((m) => !marketsOf(work).includes(m));
  if (!lost.length) return null;
  const user = { _id: ownerId };
  const inLost = marketFilter(lost);
  const [leads, followUps, appointments, clients] = await Promise.all([
    Lead.countDocuments({ assignedTo: user._id, isDeleted: false, status: { $nin: CLOSED_LEAD_STATUSES }, ...inLost }),
    FollowUp.countDocuments({ assignedTo: user._id, status: { $in: ["pending", "missed"] }, ...inLost }),
    Appointment.countDocuments({ assignedBdr: user._id, status: { $in: ACTIVE_APPOINTMENT_STATUSES }, ...inLost }),
    Client.countDocuments({ accountManager: user._id, ...inLost }),
  ]);
  const parts = [[leads, "open lead"], [followUps, "follow-up"], [appointments, "appointment"], [clients, "client"]]
    .filter(([n]) => n)
    .map(([n, label]) => `${n} ${label}${n === 1 ? "" : "s"}`);
  return parts.length ? { market: MARKETS.label(lost[0]), summary: parts.join(", ") } : null;
}

/** Taking a market away from someone who still owns work in it would hide that work from them. */
async function assertNoWorkOutside(user: { _id: Types.ObjectId; name: string }, work: WorkMarket) {
  const outside = await workOutside(user._id, work);
  if (outside) throw conflict(`${user.name} still has ${outside.summary} in ${outside.market}. Reassign them first.`, { workMarket: "Reassign their work first" });
}

export async function updateUser(actor: SessionUser, id: string, body: unknown) {
  const input = parse(updateUserSchema, body);
  const user = await User.findById(id);
  if (!user) throw notFound("Employee");
  await assertMayHandle(actor, user);
  await assertMayManage(actor, user.role, input.role);
  // A market-locked role overrides whatever market was picked.
  const locked = await applyRoleMarket(input.role ?? user.role, input);
  if (locked && locked === user.workMarket && locked === user.calendar) {
    delete input.workMarket;
    delete input.calendar;
  }
  if (input.workMarket !== undefined || input.calendar !== undefined) {
    input.calendar = resolveCalendar(input.workMarket ?? user.workMarket, input.calendar ?? (user.calendar as Market | undefined));
    if (input.workMarket !== undefined) assertMarketsAllowed(actor, input.workMarket);
    assertCalendarAllowed(actor, input.calendar);
  }
  if (input.role && input.role !== user.role && id === actor.id) throw forbidden("You can't change your own role");

  if (input.email && input.email !== user.email && (await User.exists({ email: input.email }))) {
    throw conflict("An employee with this email already exists", { email: "Already in use" });
  }
  if (input.role && input.role !== user.role) {
    const open = await Lead.countDocuments({ assignedTo: user._id, isDeleted: false, status: { $nin: CLOSED_LEAD_STATUSES } });
    if (open) throw conflict(`Reassign ${user.name}'s ${open} open leads before changing their role`);
  }

  if (input.workMarket && input.workMarket !== (user.workMarket ?? "both")) await assertNoWorkOutside(user, input.workMarket);

  const before = user.toObject();
  user.set(input);
  await assertTeam(user.role, user.team);
  await user.save();
  await linkTeamManager(user);
  await audit({
    user: actor._id,
    action: "update",
    entity: "user",
    entityId: user._id,
    entityCode: user.employeeCode,
    changes: diff(before as Record<string, unknown>, input as Record<string, unknown>),
  });
}

/** Application Flows §B4 — returns a one-time temporary password to show the admin. */
export async function resetPassword(actor: SessionUser, id: string) {
  const user = await User.findById(id);
  if (!user) throw notFound("Employee");
  await assertMayHandle(actor, user);
  await assertMayManage(actor, user.role);
  const temporaryPassword = `Tmp-${randomBytes(4).toString("hex")}1`;
  user.passwordHash = await hashPassword(temporaryPassword);
  user.mustChangePassword = true;
  user.sessionVersion = (user.sessionVersion ?? 0) + 1; // signs them out everywhere
  await user.save();
  await audit({ user: actor._id, action: "update", entity: "user", entityId: user._id, entityCode: user.employeeCode, changes: { password: "reset" } });
  return { temporaryPassword };
}

/** What a user currently owns — shown before deactivation. */
export async function ownedWork(userId: string) {
  const [leads, followUps, appointments, clients] = await Promise.all([
    Lead.countDocuments({ assignedTo: userId, isDeleted: false, status: { $nin: CLOSED_LEAD_STATUSES } }),
    FollowUp.countDocuments({ assignedTo: userId, status: "pending" }),
    Appointment.countDocuments({ assignedBdr: userId, status: { $in: ACTIVE_APPOINTMENT_STATUSES }, scheduledAt: { $gte: new Date() } }),
    Client.countDocuments({ accountManager: userId }),
  ]);
  return { leads, followUps, appointments, clients, total: leads + followUps + appointments + clients };
}

const statusSchema = z.object({ isActive: z.boolean(), handoverTo: optionalObjectId("Replacement employee") });

/** Application Flows §C3 — deactivating hands every open item to a replacement. */
export async function setUserActive(actor: SessionUser, id: string, body: unknown) {
  const { isActive, handoverTo } = parse(statusSchema, body);
  if (id === actor.id) throw badRequest("You can't deactivate your own account");
  const user = await User.findById(id);
  if (!user) throw notFound("Employee");
  await assertMayHandle(actor, user);
  await assertMayManage(actor, user.role);

  if (!isActive) {
    const work = await ownedWork(id);
    if (work.total && !(can(actor, "leads.assign") && actor.scope === "all")) {
      throw forbidden(`${user.name} still owns sales work (leads, follow-ups, appointments or clients). Ask an Admin to deactivate them and hand it over.`);
    }
    if (work.total && !handoverTo) {
      throw conflict(
        `${user.name} still owns ${work.leads} leads, ${work.followUps} follow-ups, ${work.appointments} appointments and ${work.clients} clients. Choose who takes them over.`,
        { handoverTo: "Required" },
      );
    }
    if (work.total && handoverTo) await handOver(actor, user._id, handoverTo);
  }

  user.isActive = isActive;
  if (!isActive) user.sessionVersion = (user.sessionVersion ?? 0) + 1;
  await user.save();
  await audit({ user: actor._id, action: "update", entity: "user", entityId: user._id, entityCode: user.employeeCode, changes: { isActive: { from: !isActive, to: isActive } } });
}

async function handOver(actor: SessionUser, fromId: Types.ObjectId, toId: string) {
  const target = await User.findOne({ _id: toId, isActive: true });
  if (!target) throw badRequest("Replacement employee is not active", { handoverTo: "Not active" });
  const outside = await workOutside(fromId, target.workMarket);
  if (outside) {
    throw badRequest(`${target.name} doesn't work on ${outside.market} business, which includes ${outside.summary} being handed over. Choose someone who does.`, { handoverTo: "Works on the other market" });
  }

  const leadIds = await Lead.find({ assignedTo: fromId, isDeleted: false, status: { $nin: CLOSED_LEAD_STATUSES } }).distinct("_id");
  if (leadIds.length) {
    await assignLeads(actor, { leadIds: leadIds.map(String), toUserIds: [toId], reason: "Employee deactivated", moveOpenWork: true });
  }
  await withTransaction(async (session) => {
    await FollowUp.updateMany({ assignedTo: fromId, status: "pending" }, { assignedTo: target._id }, { session });
    await Appointment.updateMany(
      { assignedBdr: fromId, status: { $in: ACTIVE_APPOINTMENT_STATUSES }, scheduledAt: { $gte: new Date() } },
      { assignedBdr: target._id },
      { session },
    );
    await Client.updateMany({ accountManager: fromId }, { accountManager: target._id }, { session });
  });
  await notify([target._id], {
    type: "client_assigned",
    title: "Work handed over to you",
    message: "An employee was deactivated and their open leads, follow-ups, appointments and clients are now yours.",
    link: "/leads?assignee=me",
  });
}

// ---------------------------------------------------------------- Who works where

export type WorkforceSummary = {
  /** Active employees by "Works on" (sales visibility). */
  worksOn: Record<WorkMarket, number>;
  /** Active employees by work calendar (attendance, leave, payroll, HR team). */
  calendar: Record<Market, number>;
  total: number;
};

/** Headcount per market for the Employees page (only the workforce the viewer may see). */
export async function workforceSummary(viewer: SessionUser): Promise<WorkforceSummary> {
  const people = await User.find({ isActive: true, ...(viewer.scope !== "all" ? { team: viewer.team } : {}), ...calendarFilter(viewer.markets) })
    .select("workMarket calendar")
    .lean();
  const worksOn = { domestic: 0, international: 0, both: 0 } as Record<WorkMarket, number>;
  const calendar = { domestic: 0, international: 0 } as Record<Market, number>;
  for (const p of people) {
    const work = (p.workMarket === "domestic" || p.workMarket === "international" ? p.workMarket : "both") as WorkMarket;
    worksOn[work] += 1;
    calendar[calendarOf(p)] += 1;
  }
  return { worksOn, calendar, total: people.length };
}

// ---------------------------------------------------------------- Teams

export type TeamRow = { _id: string; name: string; description?: string; manager?: { _id: string; name: string } | null; members: number };

/**
 * Teams a single-market viewer works with: teams with someone on their market's calendar, plus empty ones.
 * null = every team (people on both markets).
 */
async function teamsInMarkets(viewer: SessionUser): Promise<Types.ObjectId[] | null> {
  if (viewer.markets.length !== 1) return null;
  const [withMine, withAnyone] = await Promise.all([
    User.find({ isActive: true, team: { $ne: null }, ...calendarFilter(viewer.markets) }).distinct("team"),
    User.find({ isActive: true, team: { $ne: null } }).distinct("team"),
  ]);
  const used = new Set(withAnyone.map(String));
  const empty = await Team.find({ _id: { $nin: [...used] } }).distinct("_id");
  return [...withMine, ...empty] as Types.ObjectId[];
}

/** A team whose members include people on another market is managed only by someone on both markets. */
async function assertTeamInMarkets(actor: SessionUser, teamId: string) {
  if (actor.markets.length === 2) return;
  const outside = await User.countDocuments({ team: teamId, isActive: true, $nor: [calendarFilter(actor.markets)] });
  if (outside) throw forbidden(`This team has members on the other market — ask an admin who works on both markets`);
}

export async function listTeams(viewer: SessionUser): Promise<TeamRow[]> {
  const mine = await teamsInMarkets(viewer);
  const filter = viewer.scope !== "all" ? { _id: viewer.team } : mine ? { _id: { $in: mine } } : {};
  const teams = await Team.find(filter).sort({ name: 1 }).populate("manager", "name").lean();
  const counts = await User.aggregate<{ _id: Types.ObjectId; n: number }>([
    { $match: { team: { $in: teams.map((t) => t._id) }, isActive: true } },
    { $group: { _id: "$team", n: { $sum: 1 } } },
  ]);
  const byTeam = new Map(counts.map((c) => [String(c._id), c.n]));
  return (serialize(teams) as unknown as TeamRow[]).map((t) => ({ ...t, members: byTeam.get(t._id) ?? 0 }));
}

const teamSchema = z.object({
  name: requiredText("Team name", 100),
  description: optionalText(300),
  manager: optionalObjectId("Manager"),
});

export async function saveTeam(actor: SessionUser, id: string | null, body: unknown) {
  const input = parse(teamSchema, body);
  if (id) await assertTeamInMarkets(actor, id);
  if (input.manager && !(await User.exists({ _id: input.manager, role: { $in: await roleKeysWith("teams.lead") }, isActive: true, ...calendarFilter(actor.markets) }))) {
    throw badRequest("Choose an active manager", { manager: "Their role can't manage a team" });
  }
  const clash = await Team.findOne({ name: input.name, ...(id ? { _id: { $ne: id } } : {}) });
  if (clash) throw conflict("A team with this name already exists", { name: "Already in use" });

  const team = id ? await Team.findByIdAndUpdate(id, input, { returnDocument: "after" }) : await Team.create(input);
  if (!team) throw notFound("Team");
  if (input.manager) await User.updateOne({ _id: input.manager }, { team: team._id });
  await audit({ user: actor._id, action: id ? "update" : "create", entity: "team", entityId: team._id, entityCode: team.name });
  return { _id: String(team._id) };
}

/** Team dropdown; a single-market viewer only sees teams of their market (and empty ones). */
export async function teamOptions(viewer?: SessionUser) {
  const mine = viewer ? await teamsInMarkets(viewer) : null;
  const rows = await Team.find(mine ? { _id: { $in: mine } } : {}).sort({ name: 1 }).select("name").lean();
  return rows.map((t) => ({ value: String(t._id), label: t.name }));
}

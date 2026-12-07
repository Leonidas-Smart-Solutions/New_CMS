import "server-only";
import { z } from "zod";
import type { SessionUser } from "@/lib/auth";
import { ADMIN_ROLE, DATA_SCOPES, MARKETS, TONES, type DataScope, type Market, type Tone } from "@/lib/constants";
import { conflict, forbidden, notFound } from "@/lib/errors";
import {
  ADMIN_PERMISSIONS,
  DEFAULT_ROLES,
  PERMISSION_GROUPS,
  isPermission,
  mayGrant,
  mayManageRole,
  withPrerequisites,
  type Permission,
} from "@/lib/permissions";
import { optionalText, parse, requiredText } from "@/lib/validation";
import { Role, User } from "@/models";
import { audit } from "./audit.service";

export type RoleRecord = {
  _id: string;
  key: string;
  name: string;
  description?: string;
  tone: Tone;
  scope: DataScope;
  requiresTeam: boolean;
  /** Everyone with the role works on this market only (e.g. International Admin). */
  market?: Market;
  permissions: Permission[];
  system: boolean;
};

// ---------------------------------------------------------------- Loading (cached)

/**
 * Roles are read on every request (to build the signed-in user's permissions), so they are cached
 * in memory per server instance. Changes made here clear the cache at once; other instances
 * (serverless) pick them up within CACHE_MS.
 */
const CACHE_MS = 15_000;
const g = globalThis as unknown as { __roles?: { at: number; roles: RoleRecord[] }; __rolesSeeded?: Promise<void>; __rolesSeededFor?: string };

/**
 * Inserts any missing built-in role. Never overwrites a role someone has edited.
 * Remembered per set of built-in keys, so a built-in role added in a later version is created
 * even on a server (or dev hot-reload) that already ran this before.
 */
const DEFAULT_KEYS = DEFAULT_ROLES.map((r) => r.key).join(",");
function ensureDefaults() {
  if (g.__rolesSeededFor !== DEFAULT_KEYS) {
    g.__rolesSeeded = undefined;
    g.__rolesSeededFor = DEFAULT_KEYS;
  }
  g.__rolesSeeded ??= (async () => {
    await Promise.all(
      DEFAULT_ROLES.map((r) =>
        Role.updateOne({ key: r.key }, { $setOnInsert: { ...r, system: true } }, { upsert: true }).catch((e) => {
          if ((e as { code?: number }).code !== 11000) throw e;
        }),
      ),
    );
  })().catch((e) => {
    g.__rolesSeeded = undefined;
    throw e;
  });
  return g.__rolesSeeded;
}

export async function loadRoles(): Promise<RoleRecord[]> {
  if (g.__roles && Date.now() - g.__roles.at < CACHE_MS) return g.__roles.roles;
  await ensureDefaults();
  const rows = await Role.find().sort({ system: -1, createdAt: 1 }).lean();
  const roles: RoleRecord[] = rows.map((r) => ({
    _id: String(r._id),
    key: r.key,
    name: r.name,
    description: r.description ?? undefined,
    tone: r.tone as Tone,
    scope: r.scope as DataScope,
    requiresTeam: !!r.requiresTeam,
    market: (r.market as Market | undefined) ?? undefined,
    // Admin always gets every permission, including ones added to the app later.
    permissions: r.key === ADMIN_ROLE ? ADMIN_PERMISSIONS : (r.permissions ?? []).filter(isPermission),
    system: !!r.system,
  }));
  // Built-ins first in their usual order (they're created together, so createdAt can't order them), then custom roles oldest first.
  const builtIn = (key: string) => {
    const i = DEFAULT_ROLES.findIndex((d) => d.key === key);
    return i < 0 ? DEFAULT_ROLES.length : i;
  };
  roles.sort((a, b) => builtIn(a.key) - builtIn(b.key));
  g.__roles = { at: Date.now(), roles };
  return roles;
}

const clearCache = () => {
  g.__roles = undefined;
};

export async function getRole(key: string) {
  return (await loadRoles()).find((r) => r.key === key);
}

/** Keys of roles holding any of these permissions — e.g. who can be assigned leads. */
export async function roleKeysWith(...permissions: Permission[]) {
  return (await loadRoles()).filter((r) => permissions.some((p) => r.permissions.includes(p))).map((r) => r.key);
}

/** Keys of roles matching a condition (e.g. sales people who see only their own records). */
export async function roleKeysWhere(test: (role: RoleRecord) => boolean) {
  return (await loadRoles()).filter(test).map((r) => r.key);
}

/**
 * Role names and colours in the same shape as the constants lists, so
 * <OptionBadge of={roles} value={u.role} /> and roles.label(key) work anywhere.
 */
export async function roleDirectory() {
  const roles = await loadRoles();
  const byKey = new Map(roles.map((r) => [r.key, r]));
  return {
    list: roles,
    options: roles.map((r) => ({ value: r.key, label: r.name })),
    label: (key?: string | null) => (key ? byKey.get(key)?.name ?? key : ""),
    tone: (key?: string | null): Tone => (key ? byKey.get(key)?.tone ?? "gray" : "gray"),
    get: (key?: string | null) => (key ? byKey.get(key) : undefined),
  };
}
export type RoleDirectory = Awaited<ReturnType<typeof roleDirectory>>;

/** Roles the actor may give to an employee (none with admin powers they lack themselves). */
export async function grantableRoles(actor: SessionUser) {
  return (await loadRoles()).filter((r) => mayManageRole(actor, r));
}

// ---------------------------------------------------------------- Roles page

export type RoleRow = RoleRecord & { users: number; activeUsers: number };

export async function listRoles(): Promise<RoleRow[]> {
  const [roles, counts] = await Promise.all([
    loadRoles(),
    User.aggregate<{ _id: string; n: number; active: number }>([
      { $group: { _id: "$role", n: { $sum: 1 }, active: { $sum: { $cond: ["$isActive", 1, 0] } } } },
    ]),
  ]);
  const byKey = new Map(counts.map((c) => [c._id, c]));
  return roles.map((r) => ({ ...r, users: byKey.get(r.key)?.n ?? 0, activeUsers: byKey.get(r.key)?.active ?? 0 }));
}

const LABELS = new Map<string, string>(PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => [i.key, i.label] as [string, string])));

const roleSchema = z.object({
  name: requiredText("Role name", 50).refine((v) => v.length >= 2, "Use at least 2 characters").refine((v) => /\p{L}/u.test(v), "Use letters in the name"),
  description: optionalText(200),
  tone: z.enum(TONES, "Choose a colour").default("gray"),
  scope: z.enum(DATA_SCOPES.values, "Choose what records they see"),
  requiresTeam: z.boolean().default(false),
  /** "" = not locked (set per employee). */
  market: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.enum(MARKETS.values, "Choose a market").optional()),
  permissions: z
    .array(z.string(), "Choose permissions")
    .max(200)
    .transform((list) => [...new Set(list)])
    .refine((list) => list.every(isPermission), "Unknown permission"),
});

const slug = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 30) || "role";

async function uniqueKey(name: string) {
  const base = slug(name);
  for (let i = 1; ; i++) {
    const key = i === 1 ? base : `${base}_${i}`;
    if (!(await Role.exists({ key }))) return key;
  }
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function saveRole(actor: SessionUser, id: string | null, body: unknown) {
  const input = parse(roleSchema, body);
  const permissions = withPrerequisites(input.permissions);

  const existing = id ? await Role.findById(id) : null;
  if (id && !existing) throw notFound("Role");
  if (existing?.key === ADMIN_ROLE) throw forbidden("The Admin role always has full access and can't be changed");
  if (existing && existing.key === actor.role) throw forbidden("You can't change your own role — ask another Admin");
  if (existing && !mayManageRole(actor, { permissions: existing.permissions ?? [] })) throw forbidden("This role has powers you don't have");

  // Someone who works on one market can only make roles locked to that market.
  if (actor.markets.length === 1 && input.market !== actor.markets[0]) {
    throw forbidden(`Roles you create must be locked to ${MARKETS.label(actor.markets[0])}`);
  }

  const grant = mayGrant(actor, { permissions, scope: input.scope });
  if (!grant.ok) {
    const what = grant.missing.length ? `“${grant.missing.map((p) => LABELS.get(p) ?? p).slice(0, 3).join("”, “")}”` : "a wider data scope";
    throw forbidden(`You can't give a role ${what} — you don't have it yourself`);
  }

  // Locking an existing role to a market: everyone already holding it must work on that market only.
  if (existing && input.market && input.market !== existing.market) {
    const outside = await User.countDocuments({ role: existing.key, workMarket: { $ne: input.market } });
    if (outside) {
      throw conflict(
        `${outside} employee${outside === 1 ? " with this role works" : "s with this role work"} on other markets. Set them to ${MARKETS.label(input.market)} first, or create a new role.`,
        { market: "Employees on other markets" },
      );
    }
  }

  const clash = await Role.findOne({ name: new RegExp(`^${escapeRegex(input.name)}$`, "i"), ...(id ? { _id: { $ne: id } } : {}) }).lean();
  if (clash) throw conflict("A role with this name already exists", { name: "Already in use" });

  let role;
  if (existing) {
    const before = { name: existing.name, scope: existing.scope, requiresTeam: existing.requiresTeam, market: existing.market ?? undefined, permissions: [...(existing.permissions ?? [])] };
    existing.set({ ...input, market: input.market ?? undefined, permissions });
    if (!input.market) existing.set("market", undefined);
    role = await existing.save();
    const added = permissions.filter((p) => !before.permissions.includes(p));
    const removed = before.permissions.filter((p) => !permissions.includes(p as Permission));
    await audit({
      user: actor._id,
      action: "update",
      entity: "role",
      entityId: role._id,
      entityCode: role.name,
      changes: {
        ...(before.name !== input.name ? { name: { from: before.name, to: input.name } } : {}),
        ...(before.scope !== input.scope ? { scope: { from: before.scope, to: input.scope } } : {}),
        ...(before.requiresTeam !== input.requiresTeam ? { requiresTeam: { from: before.requiresTeam, to: input.requiresTeam } } : {}),
        ...(before.market !== input.market ? { market: { from: before.market ?? "any", to: input.market ?? "any" } } : {}),
        ...(added.length ? { added } : {}),
        ...(removed.length ? { removed } : {}),
      },
    });
  } else {
    role = await Role.create({ ...input, permissions, key: await uniqueKey(input.name), system: false });
    await audit({ user: actor._id, action: "create", entity: "role", entityId: role._id, entityCode: role.name });
  }
  clearCache();
  return { _id: String(role._id), key: role.key };
}

export async function deleteRole(actor: SessionUser, id: string) {
  const role = await Role.findById(id);
  if (!role) throw notFound("Role");
  if (role.system) throw forbidden("Built-in roles can't be deleted — you can change their permissions instead");
  if (!mayManageRole(actor, { permissions: role.permissions ?? [] })) throw forbidden("This role has powers you don't have");
  const users = await User.countDocuments({ role: role.key });
  if (users) throw conflict(`${users} employee${users === 1 ? " has" : "s have"} this role. Give them another role first.`);
  await role.deleteOne();
  await audit({ user: actor._id, action: "delete", entity: "role", entityId: role._id, entityCode: role.name });
  clearCache();
}

import type { DataScope, Market, Tone } from "./constants";

/**
 * Permission catalog. Roles are stored in the database (Role model) as a list of these keys
 * plus a data scope; this file is pure data so the API (enforcement) and the UI (menus, buttons,
 * the role editor) share it. Record-level scoping lives in services/scope.ts.
 */
type Item = { key: string; label: string; help?: string };
type Group = { key: string; label: string; help?: string; items: readonly Item[] };

export const PERMISSION_GROUPS = [
  {
    key: "sales",
    label: "Leads",
    items: [
      { key: "dashboard.view", label: "See the sales dashboard" },
      { key: "leads.view", label: "See leads" },
      { key: "leads.create", label: "Add leads" },
      { key: "leads.edit", label: "Edit leads, log calls and change status" },
      { key: "leads.editAssigned", label: "Edit leads already assigned to someone else", help: "Without this they can only edit unassigned leads and their own" },
      { key: "leads.advance", label: "Move leads past “Appointment Booked”", help: "Without this a lead can go up to Appointment Booked (telecaller rule)" },
      { key: "leads.sendEmail", label: "Send emails to leads from the company mailbox" },
      { key: "leads.bulkEmail", label: "Send bulk emails to many leads at once" },
      { key: "emailFiles.manage", label: "Manage the shared email files (brochure, price lists…)", help: "Upload files once that everyone can attach to their emails" },
      { key: "leads.import", label: "Import leads from Excel" },
      { key: "leads.assign", label: "Assign and reassign leads" },
      { key: "leads.convert", label: "Convert leads to clients" },
      { key: "leads.markLost", label: "Mark leads as lost" },
      { key: "leads.reopen", label: "Reopen lost leads" },
      { key: "leads.reopenConverted", label: "Reopen converted leads" },
      { key: "leads.delete", label: "Delete, restore and see deleted leads" },
    ],
  },
  {
    key: "activity",
    label: "Follow-ups & appointments",
    items: [
      { key: "followups.view", label: "See and schedule follow-ups" },
      { key: "followups.assign", label: "Schedule follow-ups for other people", help: "Without this they schedule only for themselves and act only on their own" },
      { key: "appointments.view", label: "See and book appointments" },
      { key: "appointments.outcome", label: "Record meeting outcomes", help: "With “Only their own” scope: only for meetings they attend" },
      { key: "appointments.overlap", label: "Book over a clashing time slot" },
    ],
  },
  {
    key: "clients",
    label: "Clients",
    items: [
      { key: "clients.view", label: "See clients" },
      { key: "clients.edit", label: "Edit clients" },
      { key: "clients.reassign", label: "Change a client's account manager" },
    ],
  },
  {
    key: "people",
    label: "People & HR",
    items: [
      { key: "employees.view", label: "See employees and teams" },
      { key: "employees.manage", label: "Add and edit employees and teams" },
      { key: "documents.view", label: "See employees' documents (ID proofs, letters…)", help: "Everyone always sees their own documents on their profile" },
      { key: "documents.manage", label: "Upload and delete employees' documents" },
      { key: "companyDocs.manage", label: "Upload and remove company documents (policies, handbook, forms…)", help: "Everyone can read company documents on the Documents page" },
      { key: "attendance.self", label: "Check in / out and see own attendance" },
      { key: "attendance.view", label: "See other people's attendance" },
      { key: "attendance.manage", label: "Mark attendance, holidays and attendance rules" },
      { key: "leave.self", label: "Apply for leave" },
      { key: "leave.approve", label: "Approve leave sent to them (reporting manager)" },
      { key: "leave.manage", label: "Approve any leave, set leave policy and balances" },
      { key: "payroll.self", label: "See own payslips" },
      { key: "payroll.view", label: "See other people's salary and payslips" },
      { key: "payroll.manage", label: "Set salaries and run payroll" },
      { key: "payroll.reopenPaid", label: "Reopen a paid payslip" },
      { key: "people.editSelf", label: "Change their own attendance, leave balance and pay", help: "Normally someone else must do it" },
    ],
  },
  {
    key: "admin",
    label: "Administration",
    items: [
      { key: "reports.view", label: "See reports" },
      { key: "settings.manage", label: "Change settings and dropdown lists" },
      { key: "roles.manage", label: "Create and edit roles" },
      { key: "audit.view", label: "See the audit log" },
    ],
  },
  {
    key: "assignable",
    label: "Can be given work",
    help: "Decides who appears in pick lists — not what they can see",
    items: [
      { key: "leads.receive", label: "Can be assigned leads" },
      { key: "appointments.attend", label: "Can attend appointments (shown as the BDR)" },
      { key: "followups.receive", label: "Can be given follow-ups by others" },
      { key: "clients.own", label: "Can be a client's account manager" },
      { key: "teams.lead", label: "Can manage a team (reporting manager)" },
    ],
  },
] as const satisfies readonly Group[];

export type Permission = (typeof PERMISSION_GROUPS)[number]["items"][number]["key"];

export const ALL_PERMISSIONS: Permission[] = PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.key));
const KNOWN = new Set<string>(ALL_PERMISSIONS);
export const isPermission = (key: string): key is Permission => KNOWN.has(key);

/** "Can be given work" flags aren't powers — anyone managing people may hand them out. */
export const ASSIGNABLE_PERMISSIONS = new Set<string>(PERMISSION_GROUPS.find((g) => g.key === "assignable")!.items.map((i) => i.key));

/**
 * Admin-level powers. Someone may only manage employees whose role holds no guarded
 * permission they lack themselves (so HR can't reset an Admin's password).
 */
export const GUARDED_PERMISSIONS = new Set<string>(["roles.manage", "settings.manage", "audit.view", "employees.manage", "people.editSelf"]);

const SCOPE_RANK: Record<DataScope, number> = { own: 0, team: 1, all: 2 };
export const scopeRank = (scope: DataScope) => SCOPE_RANK[scope] ?? 0;

/** What every signed-in user object carries for permission checks. */
export type Access = { permissions: readonly string[]; scope: DataScope };

export function can(user: { permissions: readonly string[] } | null | undefined, permission: Permission) {
  return !!user && user.permissions.includes(permission);
}

/** Landing page after sign-in: the dashboard, else the first HR page the role can open. */
export const homeFor = (user: { permissions: readonly string[] }) =>
  can(user, "dashboard.view") ? "/dashboard" : can(user, "attendance.self") ? "/attendance" : "/profile";

// ---------------------------------------------------------------- Built-in roles

export type RoleDefinition = {
  key: string;
  name: string;
  description: string;
  tone: Tone;
  scope: DataScope;
  requiresTeam: boolean;
  /** Locks everyone with the role to one market. */
  market?: Market;
  permissions: Permission[];
};

const SELF: Permission[] = ["attendance.self", "leave.self", "payroll.self"];

/** The Admin role always has every permission except the "can be given work" flags. */
export const ADMIN_PERMISSIONS: Permission[] = ALL_PERMISSIONS.filter((p) => !ASSIGNABLE_PERMISSIONS.has(p));

/**
 * Admin powers that reach across both markets (global settings, every role, the company-wide audit log)
 * or let someone change their own records. A market admin gets every other admin power.
 */
export const GLOBAL_ADMIN_ONLY: Permission[] = ["roles.manage", "settings.manage", "audit.view", "people.editSelf"];

/** Created on first start (missing ones only, edits are never overwritten). Same access as before roles became editable. */
export const DEFAULT_ROLES: RoleDefinition[] = [
  {
    key: "admin",
    name: "Admin",
    description: "Full access to everything. Can't be edited or deleted.",
    tone: "purple",
    scope: "all",
    requiresTeam: false,
    permissions: ADMIN_PERMISSIONS,
  },
  {
    key: "intl_admin",
    name: "International Admin",
    description: "Runs the international side: every international lead, client, employee, attendance, leave and payroll — nothing domestic. No global settings, roles or audit log.",
    tone: "indigo",
    scope: "all",
    requiresTeam: false,
    market: "international",
    permissions: ADMIN_PERMISSIONS.filter((p) => !GLOBAL_ADMIN_ONLY.includes(p)),
  },
  {
    key: "manager",
    name: "Manager",
    description: "Runs a sales team: assigns leads, reviews the team's work and approves their leave.",
    tone: "indigo",
    scope: "team",
    requiresTeam: false,
    permissions: [
      "dashboard.view", "leads.view", "leads.create", "leads.edit", "leads.editAssigned", "leads.advance", "leads.sendEmail", "leads.bulkEmail", "emailFiles.manage", "leads.import", "leads.assign",
      "leads.convert", "leads.markLost", "leads.reopen", "followups.view", "followups.assign", "appointments.view", "appointments.outcome",
      "appointments.overlap", "clients.view", "clients.edit", "clients.reassign", "reports.view", "employees.view",
      "attendance.view", "payroll.view", "leave.approve", ...SELF, "followups.receive", "clients.own", "teams.lead",
    ],
  },
  {
    key: "bdr",
    name: "BDR",
    description: "Works assigned leads, attends meetings and converts clients.",
    tone: "blue",
    scope: "own",
    requiresTeam: true,
    permissions: [
      "dashboard.view", "leads.view", "leads.create", "leads.edit", "leads.editAssigned", "leads.advance", "leads.sendEmail", "leads.convert", "leads.markLost",
      "followups.view", "appointments.view", "appointments.outcome", "clients.view", "clients.edit", ...SELF,
      "leads.receive", "appointments.attend", "followups.receive", "clients.own",
    ],
  },
  {
    key: "telecaller",
    name: "Telecaller",
    description: "Calls new leads and books appointments for BDRs.",
    tone: "teal",
    scope: "own",
    requiresTeam: true,
    permissions: ["dashboard.view", "leads.view", "leads.create", "leads.edit", "leads.sendEmail", "followups.view", "appointments.view", ...SELF, "followups.receive"],
  },
  {
    key: "hr",
    name: "HR",
    description: "Manages employees, attendance, leave and payroll. No access to sales data.",
    tone: "amber",
    scope: "all",
    requiresTeam: false,
    permissions: [
      "employees.view", "employees.manage", "documents.view", "documents.manage", "companyDocs.manage", "attendance.view", "attendance.manage", "leave.approve", "leave.manage",
      "payroll.view", "payroll.manage", ...SELF,
    ],
  },
];

/** Every guarded permission of `role` is one the actor also holds. */
export function mayManageRole(actor: Access, role: { permissions: readonly string[] } | undefined) {
  if (!role) return false;
  return role.permissions.every((p) => !GUARDED_PERMISSIONS.has(p) || actor.permissions.includes(p));
}

/** Role editing: can't hand out a power, or a wider data scope, than you have yourself. */
export function mayGrant(actor: Access, role: { permissions: readonly string[]; scope: DataScope }) {
  const missing = role.permissions.filter((p) => !ASSIGNABLE_PERMISSIONS.has(p) && !actor.permissions.includes(p));
  return { ok: !missing.length && scopeRank(role.scope) <= scopeRank(actor.scope), missing };
}

// ---------------------------------------------------------------- Dependencies

/** A permission that only makes sense with another one (ticking it ticks that too; unticking that unticks it). */
export const REQUIRES: Partial<Record<Permission, Permission>> = {
  "leads.create": "leads.view",
  "leads.edit": "leads.view",
  "leads.editAssigned": "leads.edit",
  "leads.advance": "leads.edit",
  "leads.sendEmail": "leads.edit",
  "leads.bulkEmail": "leads.sendEmail",
  "emailFiles.manage": "leads.sendEmail",
  "leads.import": "leads.view",
  "leads.assign": "leads.view",
  "leads.convert": "leads.view",
  "leads.markLost": "leads.view",
  "leads.reopen": "leads.view",
  "leads.reopenConverted": "leads.reopen",
  "leads.delete": "leads.view",
  "followups.assign": "followups.view",
  "appointments.outcome": "appointments.view",
  "appointments.overlap": "appointments.view",
  "clients.edit": "clients.view",
  "clients.reassign": "clients.view",
  "employees.manage": "employees.view",
  "documents.view": "employees.view",
  "documents.manage": "documents.view",
  "attendance.manage": "attendance.view",
  "payroll.manage": "payroll.view",
  "payroll.reopenPaid": "payroll.manage",
  "leave.manage": "leave.approve",
};

/** Adds every prerequisite of the chosen permissions. */
export function withPrerequisites(list: readonly string[]): Permission[] {
  const out = new Set(list.filter(isPermission));
  let grew = true;
  while (grew) {
    grew = false;
    for (const p of [...out]) {
      const need = REQUIRES[p];
      if (need && !out.has(need)) {
        out.add(need);
        grew = true;
      }
    }
  }
  return ALL_PERMISSIONS.filter((p) => out.has(p));
}

/** Removes a permission and everything that depends on it. */
export function withoutDependents(list: readonly string[], removed: Permission): Permission[] {
  const out = new Set(list.filter(isPermission));
  out.delete(removed);
  let shrank = true;
  while (shrank) {
    shrank = false;
    for (const p of [...out]) {
      const need = REQUIRES[p];
      if (need && !out.has(need)) {
        out.delete(p);
        shrank = true;
      }
    }
  }
  return ALL_PERMISSIONS.filter((p) => out.has(p));
}

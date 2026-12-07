import { DATA_SCOPES, MARKETS, TONES } from "@/lib/constants";
import { createModel, createSchema, enumField, type DocOf } from "./base";

/** A role = a named set of permissions plus a data scope. Users point at it by `key`. */
const roleSchema = createSchema({
  /** Stable id stored on users (e.g. "bdr", "team_lead"); never changes after creation. */
  key: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true, trim: true },
  description: { type: String, trim: true },
  tone: enumField(TONES, { default: "gray" }),
  scope: enumField(DATA_SCOPES.values, { default: "own" }),
  /** Employees with this role must belong to a team. */
  requiresTeam: { type: Boolean, default: false },
  /** Locks everyone with this role to one market (e.g. International Admin). Empty = set per employee. */
  market: enumField(MARKETS.values, { required: false }),
  permissions: { type: [String], default: [] },
  /** Built-in roles can be edited (except Admin) but not deleted. */
  system: { type: Boolean, default: false },
});

export const Role = createModel("Role", roleSchema);
export type RoleDoc = DocOf<typeof roleSchema>;

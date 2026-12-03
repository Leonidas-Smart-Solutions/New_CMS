import "server-only";
import type { ClientSession, Types } from "mongoose";
import type { AuditAction } from "@/lib/constants";
import { listOptions, type Paginated, type SearchParams, param } from "@/lib/query";
import { parseDateRange } from "@/lib/dates";
import { serialize } from "@/lib/serialize";
import { AuditLog } from "@/models";

type AuditInput = {
  user?: Types.ObjectId | string | null;
  action: AuditAction;
  entity: string;
  entityId?: Types.ObjectId | string;
  entityCode?: string;
  changes?: Record<string, unknown>;
};

/** Technical modification log (who changed what) — Application Flows §J2. */
export async function audit(input: AuditInput, session?: ClientSession) {
  await AuditLog.create([{ ...input, user: input.user ?? undefined }], { session });
}

/** Field-level changes between two versions: { phone: { from, to } }. */
export function diff(before: Record<string, unknown>, after: Record<string, unknown>) {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of Object.keys(after)) {
    const a = normalize(before[key]);
    const b = normalize(after[key]);
    if (JSON.stringify(a) !== JSON.stringify(b)) changes[key] = { from: a ?? null, to: b ?? null };
  }
  return changes;
}

const normalize = (v: unknown) => (v instanceof Date ? v.toISOString() : v === "" ? undefined : v);

export type AuditRow = {
  _id: string;
  action: AuditAction;
  entity: string;
  entityCode?: string;
  changes?: Record<string, { from: unknown; to: unknown }>;
  createdAt: string;
  user?: { _id: string; name: string } | null;
};

export async function listAuditLogs(params: SearchParams): Promise<Paginated<AuditRow>> {
  const { page, limit } = listOptions(params);
  const range = parseDateRange(param(params, "from"), param(params, "to"));
  const filter: Record<string, unknown> = { createdAt: { $gte: range.start, $lte: range.end } };
  for (const key of ["action", "entity", "user"] as const) {
    const value = param(params, key);
    if (value) filter[key] = value;
  }
  const code = param(params, "q");
  if (code) filter.entityCode = code.trim().toUpperCase();

  const [rows, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("user", "name")
      .lean(),
    AuditLog.countDocuments(filter),
  ]);
  return { data: serialize(rows) as unknown as AuditRow[], total, page, limit };
}

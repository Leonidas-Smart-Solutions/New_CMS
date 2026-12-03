import "server-only";
import type { ClientSession, Types } from "mongoose";
import type { ActivityType } from "@/lib/constants";
import { serialize } from "@/lib/serialize";
import { Activity } from "@/models";

type Id = Types.ObjectId | string;

export type ActivityInput = {
  lead: Id;
  client?: Id | null;
  type: ActivityType;
  description: string;
  user: Id;
  meta?: Record<string, unknown>;
  occurredAt?: Date;
};

/** Adds an entry to a lead's timeline (every flow calls this — Application Flows §J1). */
export async function logActivity(input: ActivityInput | ActivityInput[], session?: ClientSession) {
  const docs = ([] as ActivityInput[]).concat(input).map((a) => ({ occurredAt: new Date(), ...a }));
  if (docs.length) await Activity.insertMany(docs, { session });
}

export async function listActivities(leadId: Id, type?: string, limit = 200) {
  const rows = await Activity.find({ lead: leadId, ...(type ? { type: type as ActivityType } : {}) })
    .sort({ occurredAt: -1 })
    .limit(limit)
    .populate("user", "name role")
    .lean();
  return serialize(rows) as unknown as ActivityRow[];
}

export type ActivityRow = {
  _id: string;
  type: ActivityType;
  description: string;
  meta?: Record<string, unknown>;
  occurredAt: string;
  user?: { _id: string; name: string; role: string } | null;
  lead?: { _id: string; leadCode: string; companyName: string } | null;
};

export async function recentActivities(leadFilter: Record<string, unknown>, limit = 15) {
  const rows = await Activity.aggregate([
    // Streams newest-first through the occurredAt index and stops once `limit` visible rows are found.
    { $sort: { occurredAt: -1 } },
    { $lookup: { from: "leads", localField: "lead", foreignField: "_id", as: "lead" } },
    { $unwind: "$lead" },
    { $match: prefixKeys(leadFilter, "lead.") },
    { $limit: limit },
    { $lookup: { from: "users", localField: "user", foreignField: "_id", as: "user" } },
    { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
    {
      $project: {
        type: 1,
        description: 1,
        occurredAt: 1,
        "user._id": 1,
        "user.name": 1,
        "lead._id": 1,
        "lead.leadCode": 1,
        "lead.companyName": 1,
      },
    },
  ]);
  return serialize(rows) as unknown as ActivityRow[];
}

/** Rewrites a filter like { $or: [{ assignedTo: x }] } to target an embedded document ("lead.assignedTo"). */
function prefixKeys(filter: Record<string, unknown>, prefix: string): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(filter).map(([key, value]) =>
      key.startsWith("$")
        ? [key, Array.isArray(value) ? value.map((v) => prefixKeys(v, prefix)) : value]
        : [prefix + key, value],
    ),
  );
}

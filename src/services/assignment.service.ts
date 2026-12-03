import "server-only";
import { z } from "zod";
import type { Types } from "mongoose";
import type { SessionUser } from "@/lib/auth";
import { ACTIVE_APPOINTMENT_STATUSES, CLOSED_LEAD_STATUSES, LEAD_STATUSES, MARKETS, marketOf, marketsOf } from "@/lib/constants";
import { badRequest } from "@/lib/errors";
import { withTransaction } from "@/lib/db";
import { serialize } from "@/lib/serialize";
import { objectId, optionalText, parse } from "@/lib/validation";
import { Appointment, Assignment, FollowUp, Lead, User } from "@/models";
import { logActivity } from "./activity.service";
import { audit } from "./audit.service";
import { notify } from "./notification.service";
import { assignableUserFilter, scopeFor } from "./scope";
import { roleKeysWith } from "./role.service";

const assignSchema = z.object({
  leadIds: z.array(objectId("Lead")).min(1, "Select at least one lead").max(500, "Assign up to 500 leads at a time"),
  /** One user = all leads to them; several = shared out evenly (fewest open leads first). */
  toUserIds: z.array(objectId("Employee")).min(1, "Choose who to assign to"),
  reason: optionalText(300),
  moveOpenWork: z.boolean().default(true),
});

/**
 * Assign, bulk-assign, distribute and reassign leads (Application Flows §E1–E3).
 * Returns how many leads were assigned and which were skipped.
 */
export async function assignLeads(actor: SessionUser, body: unknown) {
  const input = parse(assignSchema, body);

  const targets = await User.find({ _id: { $in: input.toUserIds }, ...(await assignableUserFilter(actor)) })
    .select("name team workMarket")
    .lean();
  if (targets.length !== new Set(input.toUserIds).size) {
    throw badRequest("You can only assign to active employees in your team", { toUserIds: "Not allowed" });
  }

  const leads = await Lead.find({ _id: { $in: input.leadIds }, isDeleted: false, ...(await scopeFor(actor, "lead")) })
    .select("leadCode companyName status assignedTo market")
    .lean();
  const skipped = leads.filter((l) => CLOSED_LEAD_STATUSES.includes(l.status)).map((l) => l.leadCode);

  // A lead only goes to people who work in its market (domestic / international).
  const eligible = new Map(
    leads.map((l) => [String(l._id), targets.filter((t) => marketsOf(t.workMarket).includes(marketOf(l.market))).map((t) => t._id)]),
  );
  const wrongMarket = leads.filter((l) => !CLOSED_LEAD_STATUSES.includes(l.status) && !eligible.get(String(l._id))!.length);
  const open = leads.filter((l) => !CLOSED_LEAD_STATUSES.includes(l.status) && eligible.get(String(l._id))!.length);
  if (wrongMarket.length && !open.length) {
    const market = MARKETS.label(marketOf(wrongMarket[0].market));
    throw badRequest(
      wrongMarket.length === 1
        ? `${wrongMarket[0].leadCode} is a ${market} lead — choose someone who works on ${market} leads`
        : `None of the chosen people work on these leads' market (domestic / international)`,
      { toUserIds: "Works on the other market" },
    );
  }

  if (!input.reason && open.some((l) => l.assignedTo)) {
    throw badRequest("Give a reason for reassigning", { reason: "Required when reassigning" });
  }

  const plan = await distribute(open, (lead) => eligible.get(String(lead._id))!);
  const names = new Map(targets.map((t) => [String(t._id), t.name]));
  const now = new Date();
  const changes = plan.filter(({ lead, to }) => String(lead.assignedTo ?? "") !== String(to));

  await withTransaction(async (session) => {
    for (const { lead, to } of changes) {
      const from = lead.assignedTo ?? null;
      await Lead.updateOne(
        { _id: lead._id },
        { assignedTo: to, assignedAt: now, ...(lead.status === "new" ? { status: "assigned" } : {}) },
        { session },
      );
      if (from && input.moveOpenWork) {
        await FollowUp.updateMany({ lead: lead._id, assignedTo: from, status: "pending" }, { assignedTo: to }, { session });
        await Appointment.updateMany(
          { lead: lead._id, assignedBdr: from, status: { $in: ACTIVE_APPOINTMENT_STATUSES } },
          { assignedBdr: to },
          { session },
        );
      }
    }
    await Assignment.insertMany(
      changes.map(({ lead, to }) => ({ lead: lead._id, fromUser: lead.assignedTo, toUser: to, assignedBy: actor._id, assignedAt: now, reason: input.reason })),
      { session },
    );
    await logActivity(
      changes.map(({ lead, to }) => ({
        lead: lead._id,
        type: "assignment" as const,
        user: actor._id,
        description: lead.assignedTo
          ? `Reassigned to ${names.get(String(to))}${input.reason ? `: ${input.reason}` : ""}`
          : `Assigned to ${names.get(String(to))} by ${actor.name}`,
        meta: { from: lead.assignedTo ? String(lead.assignedTo) : null, to: String(to) },
      })),
      session,
    );
  });

  await audit({ user: actor._id, action: "update", entity: "lead", changes: { assigned: changes.map((c) => c.lead.leadCode), reason: input.reason } });
  await notifyAssignments(actor, changes);
  return { assigned: changes.length, skipped, wrongMarket: wrongMarket.map((l) => l.leadCode) };
}

type LeadLite = { _id: Types.ObjectId; leadCode: string; companyName: string; status: string; assignedTo?: Types.ObjectId | null };

/** Round-robin, starting with the person who currently has the fewest open leads, among the people each lead may go to. */
async function distribute(leads: LeadLite[], eligibleFor: (lead: LeadLite) => Types.ObjectId[]) {
  const userIds = [...new Map(leads.flatMap(eligibleFor).map((id) => [String(id), id])).values()];
  if (userIds.length === 1) return leads.map((lead) => ({ lead, to: userIds[0] }));
  const counts = await Lead.aggregate<{ _id: Types.ObjectId; n: number }>([
    { $match: { assignedTo: { $in: userIds }, isDeleted: false, status: { $nin: CLOSED_LEAD_STATUSES } } },
    { $group: { _id: "$assignedTo", n: { $sum: 1 } } },
  ]);
  const load = new Map(userIds.map((id) => [String(id), 0]));
  counts.forEach((c) => load.set(String(c._id), c.n));
  return leads.map((lead) => {
    const allowed = new Set(eligibleFor(lead).map(String));
    const [next] = [...load.entries()].filter(([id]) => allowed.has(id)).sort((a, b) => a[1] - b[1]);
    load.set(next[0], next[1] + 1);
    return { lead, to: userIds.find((id) => String(id) === next[0])! };
  });
}

/** One notification per person (a summary when they receive several leads). */
async function notifyAssignments(actor: SessionUser, changes: { lead: LeadLite; to: Types.ObjectId }[]) {
  const byTarget = Map.groupBy(changes, (c) => String(c.to));
  for (const [to, items] of byTarget) {
    const [first] = items;
    const single = items.length === 1;
    await notify([to], {
      type: first.lead.assignedTo ? "lead_reassigned" : "lead_assigned",
      title: single ? `New lead: ${first.lead.companyName}` : `${items.length} new leads assigned to you`,
      message: single ? `${first.lead.leadCode} was assigned to you by ${actor.name}` : `Assigned by ${actor.name}`,
      link: single ? `/leads/${first.lead._id}` : "/leads?assignee=me",
    });
  }
  const previousOwners = Map.groupBy(changes.filter((c) => c.lead.assignedTo), (c) => String(c.lead.assignedTo));
  for (const [from, items] of previousOwners) {
    await notify([from], {
      type: "lead_reassigned",
      title: items.length === 1 ? `${items[0].lead.leadCode} was reassigned` : `${items.length} of your leads were reassigned`,
      message: `Reassigned by ${actor.name}`,
    });
  }
}

export type AssignmentRow = {
  _id: string;
  assignedAt: string;
  reason?: string;
  fromUser?: { name: string } | null;
  toUser?: { name: string } | null;
  assignedBy?: { name: string } | null;
};

export async function assignmentHistory(leadId: string) {
  const rows = await Assignment.find({ lead: leadId })
    .sort({ assignedAt: -1 })
    .populate("fromUser toUser assignedBy", "name")
    .lean();
  return serialize(rows) as unknown as AssignmentRow[];
}

export type AllocationRow = { userId: string; name: string; counts: Record<string, number>; open: number; convertedThisMonth: number };

/** Employee-wise open lead count by status (Application Flows §E4). */
export async function allocation(actor: SessionUser, monthStart: Date): Promise<AllocationRow[]> {
  const users = await User.find({ ...(await assignableUserFilter(actor)), role: { $in: await roleKeysWith("leads.receive") } }).select("name").sort({ name: 1 }).lean();
  const ids = users.map((u) => u._id);
  const rows = await Lead.aggregate<{ _id: { user: Types.ObjectId; status: string }; n: number }>([
    { $match: { isDeleted: false, assignedTo: { $in: ids } } },
    {
      $match: {
        $or: [{ status: { $nin: CLOSED_LEAD_STATUSES } }, { status: "converted", convertedAt: { $gte: monthStart } }],
      },
    },
    { $group: { _id: { user: "$assignedTo", status: "$status" }, n: { $sum: 1 } } },
  ]);

  return users.map((u) => {
    const counts = Object.fromEntries(LEAD_STATUSES.values.map((s) => [s, 0])) as Record<string, number>;
    rows.filter((r) => String(r._id.user) === String(u._id)).forEach((r) => (counts[r._id.status] = r.n));
    const open = Object.entries(counts)
      .filter(([s]) => !CLOSED_LEAD_STATUSES.includes(s as never))
      .reduce((sum, [, n]) => sum + n, 0);
    return { userId: String(u._id), name: u.name, counts, open, convertedThisMonth: counts.converted };
  });
}

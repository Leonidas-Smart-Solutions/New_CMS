import "server-only";
import type { Types } from "mongoose";
import type { SessionUser } from "@/lib/auth";
import { LEAD_STATUSES, type LeadStatus } from "@/lib/constants";
import { notFound } from "@/lib/errors";
import { FollowUp, Lead } from "@/models";
import { logActivity } from "./activity.service";
import { audit } from "./audit.service";
import { scopeFor } from "./scope";

/**
 * Lead helpers shared by the lead, follow-up, appointment and client services.
 * Kept separate so those services don't import each other.
 */

/** Loads a lead the user can see, or throws 404 (never reveals that it exists). */
export async function findLead(user: SessionUser, id: string) {
  const lead = await Lead.findOne({ _id: id, isDeleted: false, ...(await scopeFor(user, "lead")) });
  if (!lead) throw notFound("Lead");
  return lead;
}

/** Writes the timeline + audit entries for a status change. */
export async function logStatusChange(
  user: SessionUser,
  lead: { _id: Types.ObjectId; leadCode: string; status: LeadStatus; client?: Types.ObjectId | null },
  from: LeadStatus,
  remark?: string,
) {
  if (from === lead.status) return;
  await logActivity({
    lead: lead._id,
    client: lead.client,
    type: "status_change",
    user: user._id,
    description: `Status changed from ${LEAD_STATUSES.label(from)} to ${LEAD_STATUSES.label(lead.status)}${remark ? `: ${remark}` : ""}`,
    meta: { from, to: lead.status },
  });
  await audit({
    user: user._id,
    action: "update",
    entity: "lead",
    entityId: lead._id,
    entityCode: lead.leadCode,
    changes: { status: { from, to: lead.status } },
  });
}

/** Recomputes the cached "next follow-up" shown in lead lists. */
export async function refreshNextFollowUp(leadId: Types.ObjectId | string) {
  const next = await FollowUp.findOne({ lead: leadId, status: { $in: ["pending", "missed"] } })
    .sort({ dueAt: 1 })
    .select("dueAt")
    .lean();
  await Lead.updateOne({ _id: leadId }, { nextFollowUpAt: next?.dueAt ?? null });
}

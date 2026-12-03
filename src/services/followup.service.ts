import "server-only";
import { z } from "zod";
import type { SessionUser } from "@/lib/auth";
import { FOLLOWUP_TYPES, REMINDER_RULES, marketOf, type FollowUpStatus } from "@/lib/constants";
import { badRequest, forbidden, notFound } from "@/lib/errors";
import { addMinutes, endOfDay, formatDateTime, parseDateRange, startOfDay } from "@/lib/dates";
import { listOptions, param, type Paginated, type SearchParams } from "@/lib/query";
import { serialize } from "@/lib/serialize";
import { futureDateTime, objectId, optionalObjectId, optionalText, parse, requiredText } from "@/lib/validation";
import { FollowUp, User, nextCode } from "@/models";
import { logActivity } from "./activity.service";
import { notify } from "./notification.service";
import { findLead, refreshNextFollowUp } from "./lead-access";
import { assignableUserFilter, scopeFor } from "./scope";
import { can } from "@/lib/permissions";

export type FollowUpRow = {
  _id: string;
  followUpCode: string;
  market?: string;
  dueAt: string;
  type: string;
  status: FollowUpStatus;
  notes?: string;
  outcome?: string;
  completedAt?: string;
  completedLate?: boolean;
  lead: { _id: string; leadCode: string; companyName: string; contactPerson: string; phone: string } | null;
  assignedTo?: { _id: string; name: string } | null;
};

export const FOLLOWUP_VIEWS = ["today", "overdue", "upcoming", "completed", "all"] as const;

/** Application Flows §F2 — tabbed follow-up lists. */
export async function listFollowUps(user: SessionUser, params: SearchParams): Promise<Paginated<FollowUpRow>> {
  const view = (param(params, "view") ?? "today") as (typeof FOLLOWUP_VIEWS)[number];
  const now = new Date();
  const byView: Record<string, Record<string, unknown>> = {
    today: { status: { $in: ["pending", "missed"] }, dueAt: { $gte: startOfDay(), $lte: endOfDay() } },
    overdue: { status: { $in: ["pending", "missed"] }, dueAt: { $lt: now } },
    upcoming: { status: "pending", dueAt: { $gt: endOfDay() } },
    completed: { status: "completed" },
    all: {},
  };
  const filter: Record<string, unknown> = { ...(byView[view] ?? {}), ...(await scopeFor(user, "followUp", param(params, "market"))) };

  const assignee = param(params, "assignee");
  if (assignee) filter.assignedTo = assignee === "me" ? user._id : assignee;
  const type = param(params, "type");
  if (type) filter.type = type;
  const status = param(params, "status");
  if (status && view === "all") filter.status = status;
  if (view === "all" && (param(params, "from") || param(params, "to"))) {
    const range = parseDateRange(param(params, "from"), param(params, "to"));
    filter.dueAt = { $gte: range.start, $lte: range.end };
  }
  const lead = param(params, "lead");
  if (lead) filter.lead = lead;

  const { page, limit } = listOptions(params);
  const sort: Record<string, 1 | -1> = view === "completed" ? { completedAt: -1 } : { dueAt: 1 };
  const [rows, total] = await Promise.all([
    FollowUp.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("lead", "leadCode companyName contactPerson phone")
      .populate("assignedTo", "name")
      .lean(),
    FollowUp.countDocuments(filter),
  ]);
  return { data: serialize(rows) as unknown as FollowUpRow[], total, page, limit };
}

export async function countFollowUps(user: SessionUser) {
  const scope = await scopeFor(user, "followUp");
  const open: Record<string, unknown> = { status: { $in: ["pending", "missed"] }, ...scope };
  const [today, overdue] = await Promise.all([
    FollowUp.countDocuments({ ...open, dueAt: { $gte: startOfDay(), $lte: endOfDay() } }),
    FollowUp.countDocuments({ ...open, dueAt: { $lt: new Date() } }),
  ]);
  return { today, overdue };
}

const createSchema = z.object({
  lead: objectId("Lead"),
  assignedTo: optionalObjectId("Employee"),
  dueAt: futureDateTime("Follow-up date"),
  type: z.enum(FOLLOWUP_TYPES.values, "Choose a type"),
  notes: optionalText(1000),
});

/** Application Flows §F1. */
export async function createFollowUp(user: SessionUser, body: unknown) {
  const input = parse(createSchema, body);
  const lead = await findLead(user, input.lead);

  let assignee = input.assignedTo ?? String(lead.assignedTo ?? user._id);
  if (assignee !== user.id && assignee !== String(lead.assignedTo ?? "")) {
    const allowed = await User.exists({ _id: assignee, ...(await assignableUserFilter(user, marketOf(lead.market))) });
    if (!allowed || !can(user, "followups.assign")) assignee = user.id;
  }

  const followUp = await FollowUp.create({
    ...input,
    followUpCode: await nextCode("followup", "FU"),
    market: marketOf(lead.market),
    assignedTo: assignee,
    createdBy: user._id,
  });
  await refreshNextFollowUp(lead._id);
  await logActivity({
    lead: lead._id,
    client: lead.client,
    type: "follow_up",
    user: user._id,
    description: `${FOLLOWUP_TYPES.label(input.type)} follow-up scheduled for ${formatDateTime(input.dueAt)}${input.notes ? `: ${input.notes}` : ""}`,
  });
  if (assignee !== user.id) {
    await notify([assignee], {
      type: "followup_assigned",
      title: `Follow-up: ${lead.companyName}`,
      message: `${user.name} scheduled a ${input.type} for you on ${formatDateTime(input.dueAt)}`,
      link: `/leads/${lead._id}`,
    });
  }
  return { _id: String(followUp._id) };
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("complete"), outcome: requiredText("Outcome", 1000) }),
  z.object({ action: z.literal("reschedule"), dueAt: futureDateTime("New date"), reason: requiredText("Reason", 500) }),
  z.object({ action: z.literal("cancel"), reason: requiredText("Reason", 500) }),
]);

/** Application Flows §F3–F4. */
export async function updateFollowUp(user: SessionUser, id: string, body: unknown) {
  const input = parse(actionSchema, body);
  const followUp = await FollowUp.findOne({ _id: id, ...(await scopeFor(user, "followUp")) });
  if (!followUp) throw notFound("Follow-up");
  if (!["pending", "missed"].includes(followUp.status)) throw badRequest("This follow-up is already closed");
  if (!can(user, "followups.assign") && user.scope === "own" && String(followUp.assignedTo) !== user.id) throw forbidden("This follow-up belongs to someone else");

  const lead = await findLead(user, String(followUp.lead));
  const label = FOLLOWUP_TYPES.label(followUp.type);
  let description: string;

  if (input.action === "complete") {
    const now = new Date();
    const late = followUp.status === "missed" || now > addMinutes(followUp.dueAt, REMINDER_RULES.followUpOverdueAfterMinutes);
    followUp.set({ status: "completed", outcome: input.outcome, completedAt: now, completedLate: late });
    description = `${label} follow-up completed: ${input.outcome}`;
  } else if (input.action === "reschedule") {
    description = `Follow-up moved from ${formatDateTime(followUp.dueAt)} to ${formatDateTime(input.dueAt)}: ${input.reason}`;
    followUp.set({ dueAt: input.dueAt, status: "pending", reminderSent: false });
  } else {
    followUp.set({ status: "cancelled", outcome: input.reason });
    description = `${label} follow-up cancelled: ${input.reason}`;
  }

  await followUp.save();
  await refreshNextFollowUp(lead._id);
  await logActivity({
    lead: lead._id,
    client: lead.client,
    type: input.action === "complete" ? (followUp.type as "call") : "follow_up",
    user: user._id,
    description,
  });
}

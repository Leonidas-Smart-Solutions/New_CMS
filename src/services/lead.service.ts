import "server-only";
import { z } from "zod";
import type { SessionUser } from "@/lib/auth";
import {
  ACTIVE_APPOINTMENT_STATUSES,
  CALL_OUTCOMES,
  CLOSED_LEAD_STATUSES,
  FOLLOWUP_TYPES,
  LEAD_STATUSES,
  LOGGABLE_ACTIVITY_TYPES,
  MARKETS,
  NOT_CONNECTED_OUTCOMES,
  TELECALLER_MAX_STATUS,
  isConnected,
  marketOf,
  type LeadStatus,
  type Market,
} from "@/lib/constants";
import { badRequest, conflict, forbidden, notFound } from "@/lib/errors";
import { withTransaction } from "@/lib/db";
import { can } from "@/lib/permissions";
import { endOfDay, parseDateRange, startOfDay } from "@/lib/dates";
import { listOptions, param, paramList, textSearch, type Paginated, type SearchParams } from "@/lib/query";
import { serialize, type Plain } from "@/lib/serialize";
import {
  dateTime,
  nameField,
  pastDateTime,
  normalizePhone,
  optionalEmail,
  optionalNumber,
  optionalObjectId,
  optionalText,
  optionalUrl,
  parse,
  phoneInput,
  requiredText,
} from "@/lib/validation";
import { Appointment, Client, FollowUp, Lead, User, nextCode, type LeadDoc } from "@/models";
import { logActivity } from "./activity.service";
import { audit, diff } from "./audit.service";
import { notify } from "./notification.service";
import { assertInList } from "./settings.service";
import { assignLeads } from "./assignment.service";
import { assignableUserFilter, scopeFor, workersIn } from "./scope";
import { createFollowUp } from "./followup.service";
import { findLead, logStatusChange } from "./lead-access";

type UserRef = { _id: string; name: string } | null;
export type LeadRow = Omit<Plain<LeadDoc>, "assignedTo" | "createdBy" | "client"> & {
  assignedTo?: UserRef;
  createdBy?: UserRef;
  client?: { _id: string; clientCode: string } | null;
};

// ------------------------------------------------------------------ Queries

/** Builds the Mongo filter for the leads list from URL params (Application Flows §D4). */
export async function listFilter(user: SessionUser, params: SearchParams) {
  const filter: Record<string, unknown> = { isDeleted: param(params, "deleted") === "1" && can(user, "leads.delete") };
  const and: Record<string, unknown>[] = [await scopeFor(user, "lead", param(params, "market"))];

  and.push(textSearch(param(params, "q"), ["companyName", "contactPerson", "email", "leadCode"], "phone"));

  const statuses = paramList(params, "status");
  if (statuses.length) filter.status = { $in: statuses };

  const assignee = param(params, "assignee");
  if (assignee === "me") filter.assignedTo = user._id;
  else if (assignee === "unassigned") filter.assignedTo = null;
  else if (assignee) filter.assignedTo = assignee;

  for (const key of ["source", "industry"] as const) {
    const value = param(params, key);
    if (value) filter[key] = value;
  }

  if (param(params, "from") || param(params, "to")) {
    const range = parseDateRange(param(params, "from"), param(params, "to"));
    filter.createdAt = { $gte: range.start, $lte: range.end };
  }

  const due = param(params, "followUp");
  if (due === "today") filter.nextFollowUpAt = { $gte: startOfDay(), $lte: endOfDay() };
  if (due === "overdue") filter.nextFollowUpAt = { $lt: new Date() };

  const call = param(params, "call");
  if (call === "not_connected") filter.lastCallOutcome = { $in: NOT_CONNECTED_OUTCOMES };
  else if (call === "connected") filter.lastCallOutcome = { $nin: [...NOT_CONNECTED_OUTCOMES, null] };
  else if (call === "never") filter.callAttempts = { $in: [0, null] };

  if (!statuses.length && param(params, "open") === "1") filter.status = { $nin: CLOSED_LEAD_STATUSES };

  return { ...filter, $and: and };
}

export async function listLeads(user: SessionUser, params: SearchParams): Promise<Paginated<LeadRow>> {
  const { page, limit, sort } = listOptions(params, "-createdAt", ["createdAt", "updatedAt", "companyName", "status", "nextFollowUpAt", "assignedAt", "lastCallAt", "convertedAt"]);
  const filter = await listFilter(user, params);
  const [rows, total] = await Promise.all([
    Lead.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).populate("assignedTo", "name").lean(),
    Lead.countDocuments(filter),
  ]);
  return { data: serialize(rows) as unknown as LeadRow[], total, page, limit };
}

export async function getLead(user: SessionUser, id: string) {
  const lead = await Lead.findOne({ _id: id, ...(await scopeFor(user, "lead")) })
    .populate("assignedTo createdBy", "name")
    .populate("client", "clientCode")
    .lean();
  if (!lead || (lead.isDeleted && !can(user, "leads.delete"))) throw notFound("Lead");
  return serialize(lead) as unknown as LeadRow;
}

/** Leads for pickers (e.g. booking an appointment from the calendar). */
export async function leadOptions(user: SessionUser, q?: string) {
  const rows = await Lead.find({
    isDeleted: false,
    status: { $nin: CLOSED_LEAD_STATUSES },
    $and: [await scopeFor(user, "lead"), textSearch(q, ["companyName", "contactPerson", "leadCode", "email"], "phone")],
  })
    .sort({ updatedAt: -1 })
    .limit(20)
    .select("leadCode companyName contactPerson phone status")
    .lean();
  return rows.map((l) => ({
    value: String(l._id),
    label: l.companyName,
    description: `${l.contactPerson} · +${l.phone} · ${l.leadCode} · ${LEAD_STATUSES.label(l.status)}`,
  }));
}

// ------------------------------------------------------------------ Duplicates

/**
 * Application Flows §D2. Returns a user-facing message when the phone/email already belongs
 * to an active lead. Details are only shown when the user is allowed to see that lead.
 */
export async function findDuplicate(user: SessionUser, input: { phone?: string; email?: string }, excludeId?: string) {
  const or: Record<string, unknown>[] = [];
  // The market isn't known while typing, so match the number read either way (domestic / international).
  const phones = input.phone ? [...new Set([normalizePhone(input.phone, "domestic"), normalizePhone(input.phone, "international")])] : [];
  const email = input.email?.trim().toLowerCase();
  if (phones.length) or.push({ phone: { $in: phones } });
  if (email) or.push({ email });
  if (!or.length) return null;

  const match = await Lead.findOne({ isDeleted: false, $or: or, ...(excludeId ? { _id: { $ne: excludeId } } : {}) })
    .populate<{ assignedTo: { name: string } | null }>("assignedTo", "name")
    .populate<{ client: { clientCode: string } | null }>("client", "clientCode")
    .lean();
  if (!match) return null;

  // Say which value clashed, so a duplicate email isn't reported on the phone field.
  const field: "phone" | "email" = phones.includes(match.phone) ? "phone" : "email";
  const what = field === "phone" ? "This phone number" : "This email address";
  const visible = await Lead.exists({ _id: match._id, ...(await scopeFor(user, "lead")) });
  if (!visible) {
    return { message: `${what} already belongs to a lead handled by another team. Contact your Manager.`, leadId: null, field };
  }
  const where = match.client ? `already a client (${match.client.clientCode})` : `status ${LEAD_STATUSES.label(match.status)}`;
  const owner = match.assignedTo ? `, assigned to ${match.assignedTo.name}` : "";
  return { message: `${what} already belongs to ${match.leadCode} ${match.companyName} (${where}${owner}).`, leadId: String(match._id), field };
}

async function assertNoDuplicate(user: SessionUser, input: { phone?: string; email?: string }, excludeId?: string) {
  const dup = await findDuplicate(user, input, excludeId);
  if (dup) throw conflict(dup.message, { [dup.field]: dup.field === "phone" ? "Number already used by another lead" : "Email already used by another lead" });
}

// ------------------------------------------------------------------ Create / edit

const leadFields = {
  companyName: requiredText("Company name"),
  contactPerson: nameField("Contact person", 200),
  designation: optionalText(100),
  /** As typed; normalised with the lead's market (international numbers keep their own country code). */
  phone: phoneInput,
  email: optionalEmail,
  industry: optionalText(100),
  website: optionalUrl,
  location: optionalText(200),
  source: requiredText("Lead source", 100),
  market: z.enum(MARKETS.values, "Choose Domestic or International"),
  dealValue: optionalNumber,
  remarks: optionalText(2000),
};
export const leadSchema = z.object(leadFields);

/** Users only add or move leads into markets they work in (otherwise the lead would vanish from their view). */
function assertMarket(user: SessionUser, market: Market | undefined) {
  if (market && !user.markets.includes(market)) {
    throw badRequest(`You don't work on ${MARKETS.label(market)} leads`, { market: "Not one of your markets" });
  }
}
const createLeadSchema = leadSchema.extend({ assignedTo: optionalObjectId("Employee") });
const updateLeadSchema = z.object(leadFields).partial().extend({ expectedUpdatedAt: optionalText(40) });

/** Application Flows §D1. */
export async function createLead(user: SessionUser, body: unknown) {
  const { assignedTo, ...input } = parse(createLeadSchema, body);
  input.phone = normalizePhone(input.phone, input.market);
  assertMarket(user, input.market);
  await assertInList("lead_sources", input.source, "source");
  await assertInList("industries", input.industry, "industry");
  await assertNoDuplicate(user, input);
  const assign = assignedTo && can(user, "leads.assign");
  if (assign && !(await User.exists({ _id: assignedTo, ...(await assignableUserFilter(user, input.market)) }))) {
    throw badRequest(`Choose someone from your team who works on ${MARKETS.label(input.market)} leads`, { assignedTo: "Works on the other market" });
  }

  const lead = await Lead.create({ ...input, leadCode: await nextCode("lead", "LD"), createdBy: user._id });
  await logActivity({ lead: lead._id, type: "note", user: user._id, description: `Lead created by ${user.name}` });
  await audit({ user: user._id, action: "create", entity: "lead", entityId: lead._id, entityCode: lead.leadCode });

  if (assign) {
    await assignLeads(user, { leadIds: [String(lead._id)], toUserIds: [assignedTo] });
  }
  return { _id: String(lead._id), leadCode: lead.leadCode };
}

/** Application Flows §D6. Without "edit assigned leads" (telecallers) a lead is editable only until it is assigned to someone else. */
export async function updateLead(user: SessionUser, id: string, body: unknown) {
  const { expectedUpdatedAt, ...input } = parse(updateLeadSchema, body);
  const lead = await findLead(user, id);
  if (!can(user, "leads.editAssigned") && lead.assignedTo && String(lead.assignedTo) !== user.id) throw forbidden("This lead is assigned — ask the BDR or your Manager to edit it");

  if (expectedUpdatedAt && lead.updatedAt && new Date(expectedUpdatedAt).getTime() !== lead.updatedAt.getTime()) {
    throw conflict("This lead was updated by someone else. Reload to see the latest changes.");
  }
  if (input.phone) input.phone = normalizePhone(input.phone, input.market ?? marketOf(lead.market));
  if (input.market && input.market !== marketOf(lead.market)) await assertMarketChange(user, lead, input.market);
  if (input.source) await assertInList("lead_sources", input.source, "source");
  if (input.industry) await assertInList("industries", input.industry, "industry");
  if ((input.phone && input.phone !== lead.phone) || (input.email && input.email !== lead.email)) {
    await assertNoDuplicate(user, { phone: input.phone, email: input.email }, id);
  }

  const changes = diff(lead.toObject() as Record<string, unknown>, input as Record<string, unknown>);
  if (!Object.keys(changes).length) return { updated: false };

  lead.set(input);
  await lead.save();
  if (changes.market) await moveRelatedToMarket(lead._id, lead.market);
  await logActivity({ lead: lead._id, client: lead.client, type: "note", user: user._id, description: changes.market ? `Moved to ${MARKETS.label(lead.market)}${Object.keys(changes).length > 1 ? ` · updated ${Object.keys(changes).filter((k) => k !== "market").join(", ")}` : ""}` : `Updated ${Object.keys(changes).join(", ")}` });
  await audit({ user: user._id, action: "update", entity: "lead", entityId: lead._id, entityCode: lead.leadCode, changes });
  return { updated: true };
}

/** Moving a lead to the other market: the mover must work in it, and so must whoever owns the lead's work. */
async function assertMarketChange(user: SessionUser, lead: LeadDoc, market: Market) {
  assertMarket(user, market);
  const owners = [
    lead.assignedTo,
    ...(await FollowUp.find({ lead: lead._id, status: { $in: ["pending", "missed"] } }).distinct("assignedTo")),
    ...(await Appointment.find({ lead: lead._id, status: { $in: ACTIVE_APPOINTMENT_STATUSES } }).distinct("assignedBdr")),
    ...(lead.client ? await Client.find({ _id: lead.client }).distinct("accountManager") : []),
  ].filter(Boolean);
  const outside = await User.find({ _id: { $in: owners }, $nor: [workersIn(market)] }).select("name").lean();
  if (outside.length) {
    throw conflict(
      `${outside.map((u) => u.name).join(", ")} ${outside.length === 1 ? "doesn't" : "don't"} work on ${MARKETS.label(market)} leads. Reassign the lead (and its follow-ups and appointments) first.`,
      { market: "Reassign first" },
    );
  }
}

/** Follow-ups, appointments and the client always share their lead's market. */
async function moveRelatedToMarket(leadId: LeadDoc["_id"], market: Market) {
  await Promise.all([
    FollowUp.updateMany({ lead: leadId }, { market }),
    Appointment.updateMany({ lead: leadId }, { market }),
    Client.updateMany({ lead: leadId }, { market }),
  ]);
}

// ------------------------------------------------------------------ Status

/** Statuses that need their own flow (dialog) instead of a plain status change. */
const DEDICATED_FLOW: Partial<Record<LeadStatus, string>> = {
  assigned: "Use Assign to set an owner",
  appointment_booked: "Book an appointment instead",
  converted: "Use Convert to create the client",
  lost: "Use Mark Lost and choose a reason",
};

const statusSchema = z.object({
  status: z.enum(LEAD_STATUSES.values, "Choose a status"),
  remark: optionalText(1000),
  dealValue: optionalNumber,
  followUpAt: z.preprocess((v) => (v === "" ? undefined : v), dateTime("Follow-up date").optional()),
  followUpType: z.enum(FOLLOWUP_TYPES.values).default("call"),
});

/** Application Flows §D8. */
export async function changeStatus(user: SessionUser, id: string, body: unknown) {
  const input = parse(statusSchema, body);
  const lead = await findLead(user, id);
  const from = lead.status;

  if (CLOSED_LEAD_STATUSES.includes(from)) throw badRequest("This lead is closed. Reopen it first.");
  if (DEDICATED_FLOW[input.status]) throw badRequest(DEDICATED_FLOW[input.status]!);
  if (!can(user, "leads.advance") && statusRank(input.status) > statusRank(TELECALLER_MAX_STATUS)) {
    throw forbidden("Your role can move leads up to Appointment Booked");
  }
  if (input.status === "follow_up_required" && !input.followUpAt && !(await FollowUp.exists({ lead: lead._id, status: "pending" }))) {
    throw badRequest("Pick a follow-up date", { followUpAt: "Required for Follow-up Required" });
  }

  lead.status = input.status;
  if (input.dealValue !== undefined) lead.dealValue = input.dealValue;
  await lead.save();
  await logStatusChange(user, lead, from, input.remark);

  if (input.followUpAt) {
    await createFollowUp(user, { lead: id, dueAt: input.followUpAt.toISOString(), type: input.followUpType, notes: input.remark });
  }
}

const statusRank = (s: LeadStatus) => LEAD_STATUSES.values.indexOf(s);

const lostSchema = z.object({ lostReason: requiredText("Lost reason", 100), lostNote: optionalText(1000) });

/** Application Flows §D9 — also cancels open follow-ups and appointments. */
export async function markLost(user: SessionUser, id: string, body: unknown) {
  const input = parse(lostSchema, body);
  await assertInList("lost_reasons", input.lostReason, "lostReason");
  const lead = await findLead(user, id);
  if (CLOSED_LEAD_STATUSES.includes(lead.status)) throw badRequest("This lead is already closed");
  const from = lead.status;

  const cancelledAppointments = await withTransaction(async (session) => {
    await Lead.updateOne({ _id: lead._id }, { status: "lost", ...input, nextFollowUpAt: null }, { session });
    await FollowUp.updateMany({ lead: lead._id, status: "pending" }, { status: "cancelled", outcome: "Lead marked Lost" }, { session });
    const upcoming = await Appointment.find({ lead: lead._id, status: { $in: ACTIVE_APPOINTMENT_STATUSES } }, null, { session }).lean();
    await Appointment.updateMany({ _id: { $in: upcoming.map((a) => a._id) } }, { status: "cancelled", remarks: "Lead marked Lost" }, { session });
    return upcoming;
  });

  lead.status = "lost";
  await logStatusChange(user, lead, from, `${input.lostReason}${input.lostNote ? ` — ${input.lostNote}` : ""}`);
  for (const appt of cancelledAppointments) {
    if (String(appt.assignedBdr) !== user.id) {
      await notify([appt.assignedBdr], {
        type: "appointment_cancelled",
        title: `Appointment cancelled: ${lead.companyName}`,
        message: `${appt.appointmentCode} was cancelled because the lead was marked Lost by ${user.name}`,
        link: "/appointments",
      });
    }
  }
}

const reopenSchema = z.object({
  status: z.enum(LEAD_STATUSES.values).refine((s) => !CLOSED_LEAD_STATUSES.includes(s), "Choose an open status"),
  reason: requiredText("Reason", 500),
  deactivateClient: z.boolean().default(false),
});

/** Application Flows §D10. Lost → "reopen leads"; Converted → also needs "reopen converted leads". */
export async function reopenLead(user: SessionUser, id: string, body: unknown) {
  const input = parse(reopenSchema, body);
  const lead = await findLead(user, id);
  if (!CLOSED_LEAD_STATUSES.includes(lead.status)) throw badRequest("Only Lost or Converted leads can be reopened");
  if (lead.status === "converted" && !can(user, "leads.reopenConverted")) throw forbidden("Your role can't reopen a converted lead");

  const from = lead.status;
  lead.status = input.status;
  lead.lostReason = undefined;
  lead.lostNote = undefined;
  await lead.save();
  if (from === "converted" && input.deactivateClient && lead.client) {
    await Client.updateOne({ _id: lead.client }, { status: "inactive" });
  }
  await logStatusChange(user, lead, from, `Reopened: ${input.reason}`);
}

// ------------------------------------------------------------------ Interactions

const interactionSchema = z
  .object({
    type: z.enum(LOGGABLE_ACTIVITY_TYPES as [string, ...string[]], "Choose a type"),
    outcome: z.preprocess((v) => (v === "" ? undefined : v), z.enum(CALL_OUTCOMES.values).optional()),
    description: optionalText(2000),
    occurredAt: z.preprocess((v) => (v === "" ? undefined : v), pastDateTime("When").optional()),
    /** Not-connected calls: when to try again (creates a call follow-up). */
    retryAt: z.preprocess((v) => (v === "" ? undefined : v), dateTime("Try again at").optional()),
  })
  .superRefine((v, ctx) => {
    if (v.type === "call" && !v.outcome) ctx.addIssue({ code: "custom", path: ["outcome"], message: "Choose how the call went" });
    if (v.type !== "call" && !v.description) ctx.addIssue({ code: "custom", path: ["description"], message: "Description is required" });
    if (v.type === "call" && isConnected(v.outcome) && !v.description) ctx.addIssue({ code: "custom", path: ["description"], message: "Note what was discussed" });
    if (v.retryAt && v.retryAt.getTime() <= Date.now()) ctx.addIssue({ code: "custom", path: ["retryAt"], message: "Pick a time in the future" });
  });

/**
 * Application Flows §D7. The first call/email/meeting moves New/Assigned leads to Contacted.
 * Returns a suggested next step for the UI based on the call outcome.
 */
export async function logInteraction(user: SessionUser, id: string, body: unknown) {
  const input = parse(interactionSchema, body);
  const lead = await findLead(user, id);
  if (input.occurredAt && input.occurredAt.getTime() > Date.now() + 60_000) throw badRequest("Time can't be in the future", { occurredAt: "In the future" });

  const isCall = input.type === "call";
  const connected = !isCall || isConnected(input.outcome);
  const attempt = isCall && !connected ? (lead.notConnectedCount ?? 0) + 1 : 0;
  const outcomeText = isCall ? `${CALL_OUTCOMES.label(input.outcome)}${attempt > 1 ? ` (attempt ${attempt})` : ""}` : "";
  await logActivity({
    lead: lead._id,
    client: lead.client,
    type: input.type as "call",
    user: user._id,
    description: isCall ? `Call: ${outcomeText}${input.description ? ` — ${input.description}` : ""}` : input.description!,
    meta: isCall ? { outcome: input.outcome, connected, attempt: attempt || undefined } : undefined,
    occurredAt: input.occurredAt,
  });

  if (isCall) {
    lead.callAttempts = (lead.callAttempts ?? 0) + 1;
    lead.notConnectedCount = attempt;
    lead.lastCallAt = input.occurredAt ?? new Date();
    lead.lastCallOutcome = input.outcome;
  }
  // Only a real conversation counts as contacting the lead; not-connected calls leave the status alone.
  if (input.type !== "note" && connected && (lead.status === "new" || lead.status === "assigned")) {
    const from = lead.status;
    lead.status = "contacted";
    await lead.save();
    await logStatusChange(user, lead, from);
  } else if (isCall) {
    await lead.save();
  }

  if (input.retryAt) {
    await createFollowUp(user, { lead: id, dueAt: input.retryAt.toISOString(), type: "call", notes: `Try again — last call: ${CALL_OUTCOMES.label(input.outcome)}` });
    return { redirect: null };
  }

  // Suggest the next step: the lead page opens that dialog for ?action=…
  const suggest = { not_interested: "lost", wrong_number: "lost", call_back: "followup" } as const;
  const next = input.outcome ? suggest[input.outcome as keyof typeof suggest] : undefined;
  return { redirect: next ? `/leads/${id}?action=${next}` : null };
}

// ------------------------------------------------------------------ Delete / restore

/** Application Flows §D11 (soft delete, Admin only). */
export async function deleteLead(user: SessionUser, id: string) {
  const lead = await findLead(user, id);
  await withTransaction(async (session) => {
    await Lead.updateOne({ _id: lead._id }, { isDeleted: true }, { session });
    await FollowUp.updateMany({ lead: lead._id, status: "pending" }, { status: "cancelled" }, { session });
    await Appointment.updateMany({ lead: lead._id, status: { $in: ACTIVE_APPOINTMENT_STATUSES } }, { status: "cancelled" }, { session });
  });
  await audit({ user: user._id, action: "delete", entity: "lead", entityId: lead._id, entityCode: lead.leadCode });
}

export async function restoreLead(user: SessionUser, id: string) {
  const lead = await Lead.findOne({ _id: id, isDeleted: true });
  if (!lead) throw notFound("Lead");
  await assertNoDuplicate(user, { phone: lead.phone, email: lead.email ?? undefined }, id);
  lead.isDeleted = false;
  await lead.save();
  await audit({ user: user._id, action: "update", entity: "lead", entityId: lead._id, entityCode: lead.leadCode, changes: { isDeleted: { from: true, to: false } } });
}

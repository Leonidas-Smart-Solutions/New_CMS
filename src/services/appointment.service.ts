import "server-only";
import { z } from "zod";
import type { SessionUser } from "@/lib/auth";
import {
  ACTIVE_APPOINTMENT_STATUSES,
  APPOINTMENT_DURATIONS,
  APPOINTMENT_MAX_DAYS_AHEAD,
  APPOINTMENT_MODES,
  CLOSED_LEAD_STATUSES,
  type AppointmentStatus,
  type LeadStatus, MARKETS, marketOf, type Market } from "@/lib/constants";
import { badRequest, conflict, forbidden, notFound } from "@/lib/errors";
import { addMinutes, formatDateTime, parseDateRange } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { listOptions, param, textSearch, type Paginated, type SearchParams } from "@/lib/query";
import { serialize } from "@/lib/serialize";
import { futureDateTime, objectId, optionalLink, optionalObjectId, optionalText, parse, requiredText } from "@/lib/validation";
import { Appointment, Lead, User, nextCode } from "@/models";
import { logActivity } from "./activity.service";
import { notify } from "./notification.service";
import { findLead, logStatusChange } from "./lead-access";
import { assignLeads } from "./assignment.service";
import { assignableUserFilter, scopeFor } from "./scope";
import { roleKeysWith } from "./role.service";

export type AppointmentRow = {
  _id: string;
  appointmentCode: string;
  market?: string;
  companyName: string;
  contactPerson: string;
  scheduledAt: string;
  durationMins: number;
  mode: "online" | "offline";
  meetingLink?: string;
  location?: string;
  status: AppointmentStatus;
  remarks?: string;
  rescheduleHistory: { from: string; to: string; reason?: string }[];
  lead: { _id: string; leadCode: string } | null;
  assignedBdr?: { _id: string; name: string } | null;
  bookedBy?: { _id: string; name: string } | null;
};

/** Appointments in a date range for the calendar views (no paging; capped for safety). */
export async function calendarAppointments(user: SessionUser, start: Date, end: Date, params: SearchParams) {
  const filter = { ...(await appointmentFilter(user, params)), scheduledAt: { $gte: start, $lte: end } };
  const rows = await Appointment.find(filter)
    .sort({ scheduledAt: 1 })
    .limit(1000)
    .populate("lead", "leadCode")
    .populate("assignedBdr bookedBy", "name")
    .lean();
  return serialize(rows) as unknown as AppointmentRow[];
}

export async function listAppointments(user: SessionUser, params: SearchParams): Promise<Paginated<AppointmentRow>> {
  const filter = await appointmentFilter(user, params);
  const { page, limit } = listOptions(params);
  const sort = param(params, "sort") === "-scheduledAt" ? { scheduledAt: -1 as const, _id: -1 as const } : { scheduledAt: 1 as const, _id: 1 as const };
  const [rows, total] = await Promise.all([
    Appointment.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("lead", "leadCode")
      .populate("assignedBdr bookedBy", "name")
      .lean(),
    Appointment.countDocuments(filter),
  ]);
  return { data: serialize(rows) as unknown as AppointmentRow[], total, page, limit };
}

/** Filters shared by the list and calendar views. */
async function appointmentFilter(user: SessionUser, params: SearchParams) {
  const filter: Record<string, unknown> = {
    ...(await scopeFor(user, "appointment", param(params, "market"))),
    ...textSearch(param(params, "q"), ["companyName", "contactPerson", "appointmentCode"]),
  };
  const status = param(params, "status");
  if (status) filter.status = status;
  const mode = param(params, "mode");
  if (mode) filter.mode = mode;
  const bdr = param(params, "bdr");
  if (bdr) filter.assignedBdr = bdr === "me" ? user._id : bdr;
  const lead = param(params, "lead");
  if (lead) filter.lead = lead;
  if (param(params, "needsOutcome") === "1") {
    // Meetings whose time has passed but nobody recorded what happened.
    filter.status = { $in: ACTIVE_APPOINTMENT_STATUSES };
    filter.scheduledAt = { $lt: new Date() };
  } else if (param(params, "from") || param(params, "to")) {
    const range = parseDateRange(param(params, "from"), param(params, "to"));
    filter.scheduledAt = { $gte: range.start, $lte: range.end };
  } else if (param(params, "upcoming") === "1") {
    filter.scheduledAt = { $gte: addMinutes(new Date(), -60) };
  }
  return filter;
}

/** Active meeting whose end time has passed without an outcome. */
export const needsOutcome = (a: { status: AppointmentStatus; scheduledAt: string | Date; durationMins?: number }) =>
  ACTIVE_APPOINTMENT_STATUSES.includes(a.status) && addMinutes(new Date(a.scheduledAt), a.durationMins ?? 30) < new Date();

export type AppointmentDetail = Omit<AppointmentRow, "lead" | "rescheduleHistory"> & {
  lead: { _id: string; leadCode: string; phone: string; email?: string; status: string } | null;
  rescheduleHistory: { from: string; to: string; reason?: string; at?: string; by?: { name: string } | null }[];
  createdAt: string;
};

/** One appointment with everything the detail panel shows (or 404 when out of scope). */
export async function getAppointment(user: SessionUser, id: string) {
  const appt = await Appointment.findOne({ _id: id, ...(await scopeFor(user, "appointment")) })
    .populate("lead", "leadCode phone email status")
    .populate("assignedBdr bookedBy rescheduleHistory.by", "name")
    .lean();
  if (!appt) throw notFound("Appointment");
  return serialize(appt) as unknown as AppointmentDetail;
}

/** Count per status for a date range (calendar header). */
export async function appointmentSummary(user: SessionUser, start: Date, end: Date) {
  const rows = await Appointment.aggregate<{ _id: AppointmentStatus; n: number }>([
    { $match: { ...(await scopeFor(user, "appointment")), scheduledAt: { $gte: start, $lte: end } } },
    { $group: { _id: "$status", n: { $sum: 1 } } },
  ]);
  const count = (...s: AppointmentStatus[]) => rows.filter((r) => s.includes(r._id)).reduce((sum, r) => sum + r.n, 0);
  const pendingOutcome = await Appointment.countDocuments({
    ...(await scopeFor(user, "appointment")),
    status: { $in: ACTIVE_APPOINTMENT_STATUSES },
    scheduledAt: { $lt: new Date() },
  });
  return {
    total: rows.reduce((s, r) => s + r.n, 0),
    upcoming: count("scheduled", "confirmed", "rescheduled"),
    completed: count("completed"),
    noShow: count("no_show"),
    cancelled: count("cancelled"),
    pendingOutcome,
  };
}

/** iCalendar (.ics) file so the BDR can add the meeting to Google/Outlook/Apple calendar. */
export async function appointmentIcs(user: SessionUser, id: string) {
  const a = await getAppointment(user, id);
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s = "") => s.replace(/\\/g, "\\\\").replace(/[,;]/g, (m) => `\\${m}`).replace(/\n/g, "\\n");
  const start = new Date(a.scheduledAt);
  const where = a.mode === "online" ? a.meetingLink : a.location;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CRM Portal//Appointments//EN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${a._id}@crm-portal`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(addMinutes(start, a.durationMins ?? 30))}`,
    `SUMMARY:${esc(`Meeting: ${a.companyName}`)}`,
    `DESCRIPTION:${esc(`${a.appointmentCode} with ${a.contactPerson}${a.lead?.phone ? ` (+${a.lead.phone})` : ""}${a.remarks ? `\n${a.remarks}` : ""}`)}`,
    ...(where ? [`LOCATION:${esc(where)}`] : []),
    ...(a.mode === "online" && a.meetingLink ? [`URL:${a.meetingLink}`] : []),
    "BEGIN:VALARM",
    "TRIGGER:-PT15M",
    "ACTION:DISPLAY",
    "DESCRIPTION:Meeting reminder",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return { fileName: `${a.appointmentCode}.ics`, body: lines.join("\r\n") };
}

const bookingSchema = z
  .object({
    lead: objectId("Lead"),
    scheduledAt: futureDateTime("Appointment date", APPOINTMENT_MAX_DAYS_AHEAD),
    durationMins: z.coerce
      .number()
      .int()
      .refine((m) => (APPOINTMENT_DURATIONS as readonly number[]).includes(m), "Choose a duration from the list")
      .default(30),
    assignedBdr: objectId("BDR"),
    mode: z.enum(APPOINTMENT_MODES.values, "Choose a mode"),
    meetingLink: optionalLink("Enter a valid meeting link, e.g. https://meet.google.com/abc-defg-hij"),
    location: optionalText(500).refine((v) => !v || v.length >= 3, "Enter at least 3 characters"),
    remarks: optionalText(1000),
    allowOverlap: z.boolean().default(false),
  })
  .refine((v) => v.mode !== "online" || v.meetingLink, { path: ["meetingLink"], message: "Meeting link is required for online meetings" })
  .refine((v) => v.mode !== "offline" || v.location, { path: ["location"], message: "Location is required for offline meetings" });

/** BDR's other active appointments that overlap the given slot. */
async function findOverlap(bdrId: string, start: Date, durationMins: number, excludeId?: string) {
  const end = addMinutes(start, durationMins);
  const nearby = await Appointment.find({
    assignedBdr: bdrId,
    status: { $in: ACTIVE_APPOINTMENT_STATUSES },
    scheduledAt: { $gte: addMinutes(start, -480), $lt: end },
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  }).lean();
  return nearby.find((a) => addMinutes(a.scheduledAt, a.durationMins ?? 30) > start);
}

async function assertBdr(user: SessionUser, bdrId: string, market: Market) {
  const bdr = await User.findOne({ _id: bdrId, role: { $in: await roleKeysWith("appointments.attend") }, ...(await assignableUserFilter(user, market)) }).select("name").lean();
  if (!bdr) throw badRequest(`Choose an active BDR from your team who works on ${MARKETS.label(market)} leads`, { assignedBdr: "Not available" });
  return bdr;
}

/** Application Flows §G1. */
export async function bookAppointment(user: SessionUser, body: unknown) {
  const { allowOverlap, ...input } = parse(bookingSchema, body);
  const lead = await findLead(user, input.lead);
  if (CLOSED_LEAD_STATUSES.includes(lead.status)) throw badRequest("This lead is closed");
  const bdr = await assertBdr(user, input.assignedBdr, marketOf(lead.market));

  // One upcoming meeting per lead: move the existing one instead of double-booking the client.
  const upcoming = await Appointment.findOne({ lead: lead._id, status: { $in: ACTIVE_APPOINTMENT_STATUSES }, scheduledAt: { $gte: new Date() } })
    .select("appointmentCode scheduledAt")
    .lean();
  if (upcoming) {
    throw conflict(
      `${lead.companyName} already has an upcoming appointment (${upcoming.appointmentCode}) on ${formatDateTime(upcoming.scheduledAt)}. Reschedule that one instead.`,
      { lead: "Already has an upcoming appointment" },
    );
  }

  const clash = await findOverlap(input.assignedBdr, input.scheduledAt, input.durationMins);
  if (clash && (!allowOverlap || !can(user, "appointments.overlap"))) {
    throw conflict(`${bdr.name} already has a meeting at ${formatDateTime(clash.scheduledAt)}. Choose another time.`, {
      scheduledAt: "BDR is busy",
    });
  }

  const appointment = await Appointment.create({
    ...input,
    appointmentCode: await nextCode("appointment", "AP"),
    companyName: lead.companyName,
    contactPerson: lead.contactPerson,
    market: marketOf(lead.market),
    bookedBy: user._id,
  });

  if (!lead.assignedTo) await assignLeads(user, { leadIds: [String(lead._id)], toUserIds: [input.assignedBdr] });
  const fresh = (await Lead.findById(lead._id))!;
  const from = fresh.status;
  if (from !== "appointment_booked") fresh.previousStatus = from;
  fresh.status = "appointment_booked";
  await fresh.save();

  await logActivity({
    lead: lead._id,
    type: "appointment",
    user: user._id,
    description: `Appointment ${appointment.appointmentCode} booked for ${formatDateTime(input.scheduledAt)} (${APPOINTMENT_MODES.label(input.mode)}) with ${bdr.name}`,
  });
  await logStatusChange(user, fresh, from);
  if (input.assignedBdr !== user.id) {
    await notify([input.assignedBdr], {
      type: "appointment_booked",
      title: `Appointment booked: ${lead.companyName}`,
      message: `${formatDateTime(input.scheduledAt)} (${APPOINTMENT_MODES.label(input.mode)}) — booked by ${user.name}`,
      link: `/appointments?focus=${appointment._id}`,
    });
  }
  return { _id: String(appointment._id), appointmentCode: appointment.appointmentCode };
}

const NEXT_STEPS = ["proposal_shared", "negotiation", "follow_up", "convert", "lost", "none"] as const;

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm") }),
  z.object({
    action: z.literal("reschedule"),
    scheduledAt: futureDateTime("New date", APPOINTMENT_MAX_DAYS_AHEAD),
    reason: requiredText("Reason", 500),
    assignedBdr: optionalObjectId("BDR"),
  }),
  z.object({ action: z.literal("cancel"), reason: requiredText("Reason", 500) }),
  z.object({ action: z.literal("complete"), remarks: requiredText("Meeting remarks", 2000), nextStep: z.enum(NEXT_STEPS).default("none") }),
  z.object({ action: z.literal("no_show"), remarks: optionalText(1000) }),
]);

/**
 * Application Flows §G2–G6. Returns `{ next }` so the UI can open the follow-up,
 * convert or mark-lost dialog after a meeting.
 */
export async function updateAppointment(user: SessionUser, id: string, body: unknown) {
  const input = parse(actionSchema, body);
  const appt = await Appointment.findOne({ _id: id, ...(await scopeFor(user, "appointment")) });
  if (!appt) throw notFound("Appointment");
  if (!ACTIVE_APPOINTMENT_STATUSES.includes(appt.status)) throw badRequest("This appointment is already closed");

  const isOutcome = input.action === "complete" || input.action === "no_show";
  if (isOutcome && (!can(user, "appointments.outcome") || (user.scope === "own" && String(appt.assignedBdr) !== user.id))) {
    throw forbidden("Only the assigned BDR or a manager can record the outcome");
  }

  const lead = await Lead.findById(appt.lead);
  if (!lead) throw notFound("Lead");
  const recipients = [appt.assignedBdr, appt.bookedBy].filter((u) => String(u) !== user.id);
  let description = "";
  let next: string | null = null;

  switch (input.action) {
    case "confirm":
      appt.status = "confirmed";
      description = `Appointment ${appt.appointmentCode} confirmed`;
      break;

    case "reschedule": {
      const bdrId = input.assignedBdr ?? String(appt.assignedBdr);
      if (input.assignedBdr) await assertBdr(user, input.assignedBdr, marketOf(lead.market));
      const clash = await findOverlap(bdrId, input.scheduledAt, appt.durationMins ?? 30, id);
      if (clash) throw conflict(`BDR already has a meeting at ${formatDateTime(clash.scheduledAt)}`, { scheduledAt: "BDR is busy" });
      appt.rescheduleHistory.push({ from: appt.scheduledAt, to: input.scheduledAt, by: user._id, at: new Date(), reason: input.reason });
      description = `Appointment moved from ${formatDateTime(appt.scheduledAt)} to ${formatDateTime(input.scheduledAt)}: ${input.reason}`;
      appt.set({ scheduledAt: input.scheduledAt, assignedBdr: bdrId, status: "rescheduled", remindersSent: [], outcomeReminderSent: false });
      recipients.push(appt.assignedBdr);
      await notify(recipients, {
        type: "appointment_rescheduled",
        title: `Appointment rescheduled: ${appt.companyName}`,
        message: `Moved to ${formatDateTime(input.scheduledAt)} by ${user.name}`,
        link: `/appointments?focus=${appt._id}`,
      });
      break;
    }

    case "cancel":
      appt.set({ status: "cancelled", remarks: input.reason });
      description = `Appointment ${appt.appointmentCode} cancelled: ${input.reason}`;
      await notify(recipients, {
        type: "appointment_cancelled",
        title: `Appointment cancelled: ${appt.companyName}`,
        message: `${input.reason} — by ${user.name}`,
        link: `/leads/${lead._id}`,
      });
      await restoreLeadStatus(user, lead, appt._id);
      break;

    case "complete":
      appt.set({ status: "completed", remarks: input.remarks });
      description = `Meeting held: ${input.remarks}`;
      if (input.nextStep === "proposal_shared" || input.nextStep === "negotiation") {
        await setLeadStatus(user, lead, input.nextStep);
      } else if (input.nextStep !== "none") {
        next = input.nextStep;
      }
      break;

    case "no_show":
      appt.set({ status: "no_show", remarks: input.remarks });
      description = `Prospect did not attend ${appt.appointmentCode}${input.remarks ? `: ${input.remarks}` : ""}`;
      next = "follow_up";
      break;
  }

  await appt.save();
  await logActivity({ lead: lead._id, client: lead.client, type: input.action === "complete" ? "meeting" : "appointment", user: user._id, description });
  // The lead page opens the matching dialog for ?action=followup|convert|lost.
  const actionKey = next === "follow_up" ? "followup" : next;
  return { redirect: actionKey ? `/leads/${lead._id}?action=${actionKey}` : null };
}

async function setLeadStatus(user: SessionUser, lead: InstanceType<typeof Lead>, status: LeadStatus) {
  if (CLOSED_LEAD_STATUSES.includes(lead.status)) return;
  const from = lead.status;
  lead.status = status;
  await lead.save();
  await logStatusChange(user, lead, from);
}

/** After a cancellation, put the lead back where it was if no other appointment is active. */
async function restoreLeadStatus(user: SessionUser, lead: InstanceType<typeof Lead>, cancelledId: unknown) {
  if (lead.status !== "appointment_booked") return;
  const others = await Appointment.exists({ lead: lead._id, _id: { $ne: cancelledId }, status: { $in: ACTIVE_APPOINTMENT_STATUSES } });
  if (!others) await setLeadStatus(user, lead, lead.previousStatus ?? "interested");
}

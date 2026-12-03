import "server-only";
import { ACTIVE_APPOINTMENT_STATUSES, REMINDER_RULES } from "@/lib/constants";
import { addMinutes, formatDateTime, formatTime, startOfDay } from "@/lib/dates";
import { Appointment, FollowUp, Team, User } from "@/models";
import { notify } from "./notification.service";

/**
 * Background reminders (Application Flows §I3). Safe to run as often as you like:
 * every notification has a dedupe key, so a second run creates nothing new.
 * Triggered by POST /api/cron/reminders (any scheduler) or the optional in-process timer.
 */
export async function runReminders(now = new Date()) {
  const result = { appointmentReminders: 0, outcomeReminders: 0, followUpReminders: 0, markedMissed: 0, digests: 0 };

  // 1. Appointments starting soon (60 and 15 minutes before by default).
  for (const minutes of REMINDER_RULES.appointmentMinutesBefore) {
    const due = await Appointment.find({
      status: { $in: ACTIVE_APPOINTMENT_STATUSES },
      scheduledAt: { $gt: now, $lte: addMinutes(now, minutes) },
      remindersSent: { $ne: minutes },
    }).lean();
    for (const a of due) {
      await notify([a.assignedBdr, minutes >= 60 ? a.bookedBy : null], {
        type: "appointment_upcoming",
        title: `Meeting at ${formatTime(a.scheduledAt)}: ${a.companyName}`,
        message: `${a.contactPerson} · ${a.mode === "online" ? a.meetingLink ?? "online" : a.location ?? "offline"}`,
        link: `/appointments?focus=${a._id}`,
        dedupeKey: `appt:${a._id}:${minutes}:${a.scheduledAt.getTime()}`,
      });
      await Appointment.updateOne({ _id: a._id }, { $addToSet: { remindersSent: minutes } });
      result.appointmentReminders++;
    }
  }

  // 2. Meetings that ended a while ago without an outcome.
  const needOutcome = await Appointment.find({
    status: { $in: ACTIVE_APPOINTMENT_STATUSES },
    scheduledAt: { $lte: addMinutes(now, -REMINDER_RULES.appointmentOutcomeAfterMinutes) },
    outcomeReminderSent: false,
  }).lean();
  for (const a of needOutcome) {
    await notify([a.assignedBdr], {
      type: "appointment_outcome",
      title: `Record outcome: ${a.companyName}`,
      message: `The meeting on ${formatDateTime(a.scheduledAt)} has no outcome yet`,
      link: `/appointments?focus=${a._id}`,
      dedupeKey: `outcome:${a._id}`,
    });
    await Appointment.updateOne({ _id: a._id }, { outcomeReminderSent: true });
    result.outcomeReminders++;
  }

  // 3. Follow-ups due soon.
  const dueSoon = await FollowUp.find({
    status: "pending",
    reminderSent: false,
    dueAt: { $gt: now, $lte: addMinutes(now, REMINDER_RULES.followUpMinutesBefore) },
  })
    .populate<{ lead: { companyName: string; _id: unknown } }>("lead", "companyName")
    .lean();
  for (const f of dueSoon) {
    await notify([f.assignedTo], {
      type: "followup_due",
      title: `Follow-up at ${formatTime(f.dueAt)}: ${f.lead?.companyName ?? ""}`,
      message: `${f.type[0].toUpperCase()}${f.type.slice(1)}${f.notes ? ` — ${f.notes}` : ""}`,
      link: `/leads/${f.lead?._id}`,
      dedupeKey: `fu:${f._id}:${f.dueAt.getTime()}`,
    });
    await FollowUp.updateOne({ _id: f._id }, { reminderSent: true });
    result.followUpReminders++;
  }

  // 4. Overdue follow-ups → Missed.
  const overdue = await FollowUp.find({ status: "pending", dueAt: { $lte: addMinutes(now, -REMINDER_RULES.followUpOverdueAfterMinutes) } })
    .populate<{ lead: { companyName: string; _id: unknown } }>("lead", "companyName")
    .lean();
  for (const f of overdue) {
    await FollowUp.updateOne({ _id: f._id }, { status: "missed" });
    await notify([f.assignedTo], {
      type: "followup_overdue",
      title: `Overdue follow-up: ${f.lead?.companyName ?? ""}`,
      message: `Was due ${formatDateTime(f.dueAt)}. Complete or reschedule it.`,
      link: "/follow-ups?view=overdue",
      dedupeKey: `fu-missed:${f._id}:${f.dueAt.getTime()}`,
    });
    result.markedMissed++;
  }

  // 5. Daily digest to each manager (first run after 9:00 local time).
  const nineAm = addMinutes(startOfDay(now), 9 * 60);
  if (now >= nineAm) result.digests = await managerDigests(now);

  return result;
}

async function managerDigests(now: Date) {
  const teams = await Team.find({ manager: { $ne: null } }).lean();
  const day = startOfDay(now).toISOString().slice(0, 10);
  let sent = 0;
  for (const team of teams) {
    const members = await User.find({ team: team._id, isActive: true }).distinct("_id");
    const count = await FollowUp.countDocuments({ assignedTo: { $in: members }, status: { $in: ["pending", "missed"] }, dueAt: { $lt: now } });
    if (!count) continue;
    await notify([team.manager], {
      type: "followup_overdue",
      title: `${team.name}: ${count} overdue follow-ups`,
      message: "Open the Pending Follow-ups report to see who needs help.",
      link: "/reports?type=pending-followups",
      dedupeKey: `digest:${team._id}:${day}`,
    });
    sent++;
  }
  return sent;
}

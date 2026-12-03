import "server-only";
import type { SessionUser } from "@/lib/auth";
import { ACTIVE_APPOINTMENT_STATUSES, LEAD_STATUSES, type Tone } from "@/lib/constants";
import type { IconName } from "@/components/ui/Icon";
import { APP_TIMEZONE, addDays, endOfDay, parseDateRange, startOfDay, startOfMonth } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { param, type SearchParams } from "@/lib/query";
import { serialize } from "@/lib/serialize";
import { Appointment, FollowUp, Lead } from "@/models";
import { recentActivities } from "./activity.service";
import { runReport } from "./report.service";
import { scopeFor } from "./scope";
import type { AppointmentRow } from "./appointment.service";
import type { FollowUpRow } from "./followup.service";

/** Everything the dashboard shows, scoped to the user's role (Application Flows §I1). */
export async function getDashboard(user: SessionUser, params: SearchParams) {
  const range = parseDateRange(param(params, "from"), param(params, "to"));
  const inRange = { $gte: range.start, $lte: range.end };
  const market = param(params, "market");
  const [leadScope, apptScope, fuScope] = await Promise.all([scopeFor(user, "lead", market), scopeFor(user, "appointment", market), scopeFor(user, "followUp", market)]);
  const leads = { isDeleted: false, ...leadScope };

  const [total, fresh, assigned, contacted, booked, pending, converted, lost] = await Promise.all([
    Lead.countDocuments({ ...leads, createdAt: inRange }),
    Lead.countDocuments({ ...leads, status: "new" }),
    Lead.countDocuments({ ...leads, assignedAt: inRange }),
    Lead.countDocuments({ ...leads, createdAt: inRange, status: { $nin: ["new", "assigned"] } }),
    Appointment.countDocuments({ ...apptScope, createdAt: inRange }),
    FollowUp.countDocuments({ ...fuScope, status: { $in: ["pending", "missed"] } }),
    Lead.countDocuments({ ...leads, status: "converted", convertedAt: inRange }),
    Lead.countDocuments({ ...leads, status: "lost", updatedAt: inRange }),
  ]);

  const q = `from=${range.from}&to=${range.to}`;
  const metrics: { label: string; value: number; href: string; icon: IconName; tone: Tone }[] = [
    { label: "Total Leads", value: total, href: `/leads?${q}`, icon: "leads", tone: "indigo" },
    { label: "New Leads", value: fresh, href: "/leads?status=new", icon: "new", tone: "blue" },
    { label: "Assigned Leads", value: assigned, href: "/leads?status=assigned", icon: "assignment_done", tone: "teal" },
    { label: "Contacted Leads", value: contacted, href: `/leads?${q}&status=contacted,interested,appointment_booked,follow_up_required,proposal_shared,negotiation`, icon: "call", tone: "purple" },
    { label: "Appointments Booked", value: booked, href: `/appointments?view=list&${q}`, icon: "appointment", tone: "indigo" },
    { label: "Follow-ups Pending", value: pending, href: "/follow-ups?view=overdue", icon: "follow_up", tone: pending ? "amber" : "gray" },
    { label: "Converted Leads", value: converted, href: "/leads?status=converted", icon: "converted", tone: "green" },
    { label: "Lost Leads", value: lost, href: "/leads?status=lost", icon: "lost", tone: "red" },
  ];

  const [todayAppointments, upcomingFollowUps, overdueFollowUps, activities, funnel, trend] = await Promise.all([
    Appointment.find({ ...apptScope, scheduledAt: { $gte: startOfDay(), $lte: endOfDay() }, status: { $in: [...ACTIVE_APPOINTMENT_STATUSES, "completed"] } })
      .sort({ scheduledAt: 1 })
      .populate("assignedBdr", "name")
      .populate("lead", "leadCode")
      .lean(),
    FollowUp.find({ ...fuScope, status: "pending", dueAt: { $gte: new Date(), $lte: addDays(endOfDay(), 7) } })
      .sort({ dueAt: 1 })
      .limit(10)
      .populate("lead", "leadCode companyName contactPerson phone")
      .populate("assignedTo", "name")
      .lean(),
    FollowUp.countDocuments({ ...fuScope, status: { $in: ["pending", "missed"] }, dueAt: { $lt: new Date() } }),
    recentActivities(leadScope),
    Lead.aggregate<{ _id: string; n: number }>([{ $match: leads }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
    conversionTrend(leads),
  ]);

  const performance = can(user, "reports.view") ? await runReport(user, "employee-performance", params) : null;

  return {
    range,
    metrics,
    todayAppointments: serialize(todayAppointments) as unknown as AppointmentRow[],
    upcomingFollowUps: serialize(upcomingFollowUps) as unknown as FollowUpRow[],
    overdueFollowUps,
    activities,
    funnel: LEAD_STATUSES.list.map((s) => ({ status: s.label, count: funnel.find((f) => f._id === s.value)?.n ?? 0 })),
    trend,
    performance,
  };
}

/** Leads created vs converted per month, last 12 months. */
async function conversionTrend(leadFilter: Record<string, unknown>) {
  const since = startOfMonth(addDays(startOfMonth(), -335));
  const month = (field: string) => ({ $dateToString: { format: "%Y-%m", date: `$${field}`, timezone: APP_TIMEZONE } });
  const [created, converted] = await Promise.all([
    Lead.aggregate<{ _id: string; n: number }>([{ $match: { ...leadFilter, createdAt: { $gte: since } } }, { $group: { _id: month("createdAt"), n: { $sum: 1 } } }]),
    Lead.aggregate<{ _id: string; n: number }>([{ $match: { ...leadFilter, convertedAt: { $gte: since } } }, { $group: { _id: month("convertedAt"), n: { $sum: 1 } } }]),
  ]);
  const months: string[] = [];
  for (let d = new Date(since); months.length < 12; d = addDays(d, 32)) {
    const key = new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIMEZONE, year: "numeric", month: "2-digit" }).format(d);
    if (!months.includes(key)) months.push(key);
    d = startOfMonth(d);
  }
  return months.map((m) => ({
    month: new Date(`${m}-15`).toLocaleString("en-IN", { month: "short", year: "2-digit" }),
    created: created.find((c) => c._id === m)?.n ?? 0,
    converted: converted.find((c) => c._id === m)?.n ?? 0,
  }));
}

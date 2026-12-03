import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { ACTIVITY_TYPES, APPOINTMENT_MODES, APPOINTMENT_STATUSES, FOLLOWUP_TYPES } from "@/lib/constants";
import { formatDateTime, formatTime, hourOf } from "@/lib/dates";
import { getDashboard } from "@/services/dashboard.service";
import { firstName } from "@/lib/validation";
import { getMyToday } from "@/services/attendance.service";
import { TodayAttendance } from "@/components/hr/TodayAttendance";
import { LeaveSummary } from "@/components/hr/LeaveSummary";
import { getAttendanceRules } from "@/services/attendance-config.service";
import { countPendingApprovals, getBalances, listLeaveTypes } from "@/services/leave.service";
import { Card, EmptyState, IconChip, PageHeader, StatCard } from "@/components/ui/Card";
import { Badge, OptionBadge } from "@/components/ui/Badge";
import { Avatar, Person } from "@/components/ui/Avatar";
import { Chart } from "@/components/ui/Chart";
import { DataTable } from "@/components/ui/DataTable";
import { activityIcon } from "@/components/ui/Icon";
import { FilterBar } from "@/components/forms/FilterBar";
import { marketFilter } from "@/components/forms/definitions";

export const metadata = { title: "Dashboard" };

const greeting = () => {
  const h = hourOf(new Date());
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

const viewAll = (href: string, label = "View all") => <Link href={href} className="link text-sm">{label}</Link>;

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requireUser("dashboard.view");
  const params = await searchParams;
  const leaveTypes = await listLeaveTypes(true);
  const [d, today, rules, balances, pendingLeaves] = await Promise.all([
    getDashboard(user, params),
    getMyToday(user),
    getAttendanceRules(user.calendar),
    getBalances(user._id, new Date().getFullYear(), leaveTypes),
    countPendingApprovals(user),
  ]);

  return (
    <>
      <PageHeader title={`${greeting()}, ${firstName(user.name)} 👋`} subtitle={`Here's what's happening from ${d.range.from} to ${d.range.to}.`} />
      {params.denied && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">You don&apos;t have access to that page.</p>}

      <TodayAttendance record={today} officeStart={rules.officeStart} showLink />
      <LeaveSummary balances={balances} types={leaveTypes} pendingApprovals={pendingLeaves} showLink />

      <Card padded={false} className="mb-6">
        <FilterBar filters={[{ name: "from", label: "From", type: "date" }, { name: "to", label: "To", type: "date" }, ...marketFilter(user.markets)]} />
      </Card>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {d.metrics.map((m) => (
          <StatCard key={m.label} label={m.label} value={m.value.toLocaleString("en-IN")} icon={m.icon} tone={m.tone} href={m.href} />
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Today's appointments" icon="appointments" actions={viewAll("/appointments?view=day")} padded={false}>
          {d.todayAppointments.length ? (
            <ul className="divide-y divide-slate-100">
              {d.todayAppointments.map((a) => (
                <li key={a._id} className="flex items-center gap-4 px-5 py-3.5">
                  <div className="w-16 shrink-0 rounded-lg bg-brand-50 py-1.5 text-center text-sm font-semibold text-brand-700">{formatTime(a.scheduledAt)}</div>
                  <div className="min-w-0 flex-1">
                    <Link className="block truncate text-sm font-medium text-slate-900 hover:text-brand-700" href={`/appointments?focus=${a._id}`}>{a.companyName}</Link>
                    <p className="truncate text-xs text-slate-500">
                      {a.contactPerson} · {a.assignedBdr?.name} · {APPOINTMENT_MODES.label(a.mode)}
                      {a.mode === "online" && a.meetingLink && <> · <a className="link" href={a.meetingLink} target="_blank" rel="noreferrer">Join</a></>}
                    </p>
                  </div>
                  <OptionBadge of={APPOINTMENT_STATUSES} value={a.status} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="appointments">No appointments today.</EmptyState>
          )}
        </Card>

        <Card
          title={<>Upcoming follow-ups {d.overdueFollowUps > 0 && <Badge tone="red" dot>{d.overdueFollowUps} overdue</Badge>}</>}
          icon="followups"
          actions={viewAll("/follow-ups")}
          padded={false}
        >
          {d.upcomingFollowUps.length ? (
            <ul className="divide-y divide-slate-100">
              {d.upcomingFollowUps.map((f) => (
                <li key={f._id} className="flex items-center gap-3 px-5 py-3.5">
                  <Avatar name={f.assignedTo?.name ?? "?"} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      <Link className="text-slate-900 hover:text-brand-700" href={`/leads/${f.lead?._id}`}>{f.lead?.companyName}</Link>
                      <span className="font-normal text-slate-500"> · {FOLLOWUP_TYPES.label(f.type)}</span>
                    </p>
                    <p className="truncate text-xs text-slate-500">{formatDateTime(f.dueAt)}{f.notes ? ` · ${f.notes}` : ""}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="followups">No follow-ups in the next 7 days.</EmptyState>
          )}
        </Card>

        <Card title="Monthly lead conversion" icon="trend">
          <Chart data={d.trend} spec={{ type: "bar", x: "month", series: [{ key: "created", label: "Created" }, { key: "converted", label: "Converted" }] }} />
        </Card>

        <Card title="Pipeline by status" icon="reports">
          <Chart data={d.funnel} spec={{ type: "bar", x: "status", series: [{ key: "count", label: "Leads" }] }} />
        </Card>

        <Card title="Recent activity" icon="message" padded={false} className={d.performance ? "" : "lg:col-span-2"}>
          {d.activities.length ? (
            <ul className="divide-y divide-slate-100">
              {d.activities.map((a) => (
                <li key={a._id} className="flex gap-3 px-5 py-3">
                  <IconChip name={activityIcon(a.type)} tone={ACTIVITY_TYPES.tone(a.type)} size="sm" />
                  <div className="min-w-0 text-sm">
                    <Link className="font-medium text-slate-900 hover:text-brand-700" href={`/leads/${a.lead?._id}`}>{a.lead?.companyName}</Link>{" "}
                    <span className="text-slate-600">{a.description}</span>
                    <p className="text-xs text-slate-400">{a.user?.name} · {formatDateTime(a.occurredAt)}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="message">No activity yet.</EmptyState>
          )}
        </Card>

        {d.performance && (
          <Card title="Employee performance" icon="employees" actions={viewAll("/reports?type=employee-performance", "Full report")} padded={false}>
            <DataTable
              rows={d.performance.rows.map((r, i) => ({ ...r, _id: String(i) }) as Record<string, unknown> & { _id: string })}
              columns={[
                { header: "Employee", cell: (r) => <Person name={String(r.employee)} /> },
                { header: "Leads", cell: (r) => String(Number(r.created) + Number(r.assigned)) },
                { header: "Appts", cell: (r) => String(r.booked) },
                { header: "Converted", cell: (r) => <span className="font-semibold text-emerald-600">{String(r.converted)}</span> },
              ]}
              empty="No team members yet."
            />
          </Card>
        )}
      </div>
    </>
  );
}

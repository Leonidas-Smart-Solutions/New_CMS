import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { APPOINTMENT_MODES, APPOINTMENT_STATUSES, MARKETS, marketOf } from "@/lib/constants";
import {
  addDays,
  addMonths,
  endOfDay,
  formatDate,
  formatDateTime,
  formatMonth,
  parseDateInput,
  startOfDay,
  startOfMonth,
  startOfWeek,
  toDateInput,
} from "@/lib/dates";
import { param, withParams } from "@/lib/query";
import {
  appointmentSummary,
  calendarAppointments,
  getAppointment,
  listAppointments,
  needsOutcome,
} from "@/services/appointment.service";
import { userOptions } from "@/services/user.service";
import { Card, PageHeader } from "@/components/ui/Card";
import { Person } from "@/components/ui/Avatar";
import { Badge, OptionBadge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { DataTable, Pagination } from "@/components/ui/DataTable";
import { ActionButton } from "@/components/forms/ActionButton";
import { FilterBar, type FilterConfig } from "@/components/forms/FilterBar";
import { appointmentFields, marketFilter, optionsOf } from "@/components/forms/definitions";
import { AppointmentActions } from "@/components/crm/RowActions";
import { AppointmentPanel, DayView, Legend, MonthView, WeekView, type CalendarLinks } from "@/components/crm/AppointmentCalendar";

export const metadata = { title: "Appointments" };

const VIEWS = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "list", label: "List" },
  { value: "outcome", label: "Needs outcome" },
] as const;
type View = (typeof VIEWS)[number]["value"];

/** Date range shown by each calendar view, and where Previous/Next go. */
function rangeFor(view: View, anchor: Date) {
  if (view === "day") return { start: startOfDay(anchor), end: endOfDay(anchor), prev: addDays(anchor, -1), next: addDays(anchor, 1), title: formatDate(anchor) };
  if (view === "month") {
    const month = startOfMonth(anchor);
    const gridStart = startOfWeek(month);
    return { start: gridStart, end: endOfDay(addDays(gridStart, 41)), prev: addMonths(month, -1), next: addMonths(month, 1), title: formatMonth(month), gridStart };
  }
  const start = startOfWeek(anchor);
  return { start, end: endOfDay(addDays(start, 6)), prev: addDays(start, -7), next: addDays(start, 7), title: `${formatDate(start)} – ${formatDate(addDays(start, 6))}` };
}

export default async function AppointmentsPage({ searchParams }: PageProps<"/appointments">) {
  const user = await requireUser("appointments.view");
  const params = await searchParams;
  const view = (VIEWS.find((v) => v.value === param(params, "view"))?.value ?? "week") as View;
  const anchor = param(params, "on") ? parseDateInput(param(params, "on")!) : new Date();
  const isCalendar = view === "day" || view === "week" || view === "month";
  const range = rangeFor(view, anchor);
  const focusId = param(params, "focus");
  const isManager = user.scope !== "own";
  const attends = can(user, "appointments.attend");

  const [calendar, list, summary, bdrs, focused] = await Promise.all([
    isCalendar ? calendarAppointments(user, range.start, range.end, params) : Promise.resolve([]),
    isCalendar ? Promise.resolve(null) : listAppointments(user, view === "outcome" ? { ...params, needsOutcome: "1", sort: "-scheduledAt" } : params),
    appointmentSummary(user, range.start, range.end),
    userOptions(user, "appointments.attend"),
    focusId ? getAppointment(user, focusId).catch(() => null) : Promise.resolve(null),
  ]);

  const here = (changes: Record<string, string | null>) => withParams("/appointments", params, changes);
  const links: CalendarLinks = {
    focus: (id) => here({ focus: id, action: null }),
    book: (day, time) => here({ action: "book", date: day, time: time ?? null, focus: null }),
    day: (day) => here({ view: "day", on: day, focus: null }),
  };
  const bookDefault = param(params, "date") ? `${param(params, "date")}T${param(params, "time") ?? "10:00"}` : undefined;

  const filters: FilterConfig[] = [
    { name: "q", label: "Search company or contact…", type: "search" },
    ...marketFilter(user.markets),
    { name: "status", label: "Status", type: "select", options: optionsOf(APPOINTMENT_STATUSES) },
    { name: "mode", label: "Mode", type: "select", options: optionsOf(APPOINTMENT_MODES) },
    ...(isManager ? [{ name: "bdr", label: "BDR", type: "select" as const, options: bdrs }] : []),
    ...(!isManager && attends ? [{ name: "bdr", label: "Show", type: "select" as const, options: [{ value: "me", label: "Only mine" }] }] : []),
    ...(view === "list" ? [{ name: "from", label: "From", type: "date" as const }, { name: "to", label: "to", type: "date" as const }] : []),
  ];

  const stats = [
    { label: isCalendar ? "In this view" : "This week", value: summary.total },
    { label: "Upcoming", value: summary.upcoming },
    { label: "Completed", value: summary.completed },
    { label: "No show", value: summary.noShow },
    { label: "Cancelled", value: summary.cancelled },
  ];

  return (
    <>
      <PageHeader
        title="Appointments"
        icon="appointments"
        subtitle={summary.pendingOutcome > 0 && (
          <Link href={here({ view: "outcome", focus: null })} className="inline-flex items-center gap-1.5 text-amber-700 hover:underline">
            <Badge tone="amber">{summary.pendingOutcome}</Badge> meeting{summary.pendingOutcome === 1 ? "" : "s"} waiting for an outcome
          </Link>
        )}
        actions={
          <ActionButton
            label="+ Book appointment"
            autoOpenKey="book"
            columns={2}
            fields={appointmentFields(bdrs.map((b) => ({ value: b.value, label: b.label })), { bdr: attends ? user.id : undefined, scheduledAt: bookDefault }, true)}
            action={{ url: "/api/appointments", submitLabel: "Book appointment" }}
          />
        }
      />

      <div className={`grid gap-5 ${focused ? "lg:grid-cols-[minmax(0,1fr)_380px]" : ""}`}>
        <Card padded={false} className={focused ? "order-2 lg:order-1" : ""}>
          <nav className="flex gap-1 overflow-x-auto border-b border-slate-100 px-3">
            {VIEWS.map((v) => (
              <Link
                key={v.value}
                href={here({ view: v.value, page: null })}
                className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium ${view === v.value ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}
              >
                {v.label}
                {v.value === "outcome" && summary.pendingOutcome > 0 && <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 text-xs text-amber-800">{summary.pendingOutcome}</span>}
              </Link>
            ))}
          </nav>
          <FilterBar filters={filters} />

          {isCalendar && (
            <div className="space-y-3 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <ButtonLink size="sm" variant="secondary" href={here({ on: toDateInput(range.prev), focus: null })} aria-label="Previous"><Icon name="prev" /></ButtonLink>
                  <ButtonLink size="sm" variant="secondary" href={here({ on: null, focus: null })}>Today</ButtonLink>
                  <ButtonLink size="sm" variant="secondary" href={here({ on: toDateInput(range.next), focus: null })} aria-label="Next"><Icon name="next" /></ButtonLink>
                  <h2 className="ml-2 text-sm font-semibold text-slate-800">{range.title}</h2>
                </div>
                <div className="flex flex-wrap gap-3 text-xs text-slate-500">
                  {stats.map((s) => <span key={s.label}><strong className="text-slate-800">{s.value}</strong> {s.label}</span>)}
                </div>
              </div>

              {view === "day" && <DayView day={range.start} items={calendar} links={links} focusId={focusId} />}
              {view === "week" && <WeekView start={range.start} items={calendar} links={links} focusId={focusId} />}
              {view === "month" && range.gridStart && (
                <MonthView month={toDateInput(startOfMonth(anchor)).slice(0, 7)} gridStart={range.gridStart} items={calendar} links={links} focusId={focusId} />
              )}
              <Legend />
            </div>
          )}

          {list && (
            <>
              <DataTable
                rows={list.data}
                empty={view === "outcome" ? "All caught up — every past meeting has an outcome." : "No appointments match these filters."}
                columns={[
                  {
                    header: "When",
                    cell: (a) => (
                      <div>
                        <Link href={links.focus(a._id)} scroll={false} className="link">{formatDateTime(a.scheduledAt)}</Link>
                        <div className="mt-0.5 flex gap-1">
                          {needsOutcome(a) && <Badge tone="amber">Needs outcome</Badge>}
                          {a.rescheduleHistory.length >= 3 && <Badge tone="amber">Rescheduled {a.rescheduleHistory.length}×</Badge>}
                        </div>
                      </div>
                    ),
                  },
                  { header: "Company", cell: (a) => <div><Link className="link" href={`/leads/${a.lead?._id}`}>{a.companyName}</Link><p className="text-xs text-slate-500">{a.appointmentCode} · {a.contactPerson}</p>{user.markets.length > 1 && <span className="mt-0.5 inline-block"><OptionBadge of={MARKETS} value={marketOf(a.market)} /></span>}</div> },
                  { header: "BDR", cell: (a) => <Person name={a.assignedBdr?.name} /> },
                  { header: "Mode", cell: (a) => (a.mode === "online" && a.meetingLink ? <a className="link" href={a.meetingLink} target="_blank" rel="noreferrer">Online ↗</a> : <span>{APPOINTMENT_MODES.label(a.mode)}{a.location ? ` · ${a.location}` : ""}</span>) },
                  { header: "Booked by", cell: (a) => a.bookedBy?.name },
                  { header: "Status", cell: (a) => <OptionBadge of={APPOINTMENT_STATUSES} value={a.status} /> },
                  { header: "", cell: (a) => <AppointmentActions appointment={a} user={user} /> },
                ]}
              />
              <Pagination total={list.total} page={list.page} limit={list.limit} params={params} basePath="/appointments" />
            </>
          )}
        </Card>

        {focused && (
          <div className="order-1 lg:order-2">
            <AppointmentPanel a={focused} user={user} closeHref={here({ focus: null })} />
          </div>
        )}
      </div>
    </>
  );
}

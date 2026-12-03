import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { HOLIDAY_SCOPES, MARKETS, type HolidayScope } from "@/lib/constants";
import { roleDirectory } from "@/services/role.service";
import { formatDay, formatMinutes, formatTime, isMonthKey, monthKey, toDateInput } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { paginate, param, withParams } from "@/lib/query";
import {
  getDailyRegister,
  getEmployeeMonth,
  getMonthlySummary,
  getMyToday,
} from "@/services/attendance.service";
import { getAttendanceRules, listHolidays, weeklyOffLabel } from "@/services/attendance-config.service";
import { Card, PageHeader, StatCard } from "@/components/ui/Card";
import { Badge, OptionBadge } from "@/components/ui/Badge";
import { Person } from "@/components/ui/Avatar";
import { buttonClass } from "@/components/ui/Button";
import { DataTable, Pagination } from "@/components/ui/DataTable";
import { Icon } from "@/components/ui/Icon";
import { ActionButton } from "@/components/forms/ActionButton";
import { FilterBar, Tabs } from "@/components/forms/FilterBar";
import { attendanceRulesFields, fillUnmarkedFields, holidayFields, markAttendanceFields, marketFilter, optionsOf } from "@/components/forms/definitions";
import { FileUpload } from "@/components/forms/FileUpload";
import { AttendanceCalendar, DayBadge, MonthNav, SummaryStrip, workedText } from "@/components/hr/attendance-ui";
import { TodayAttendance } from "@/components/hr/TodayAttendance";

export const metadata = { title: "Attendance" };

export default async function AttendancePage({ searchParams }: PageProps<"/attendance">) {
  const user = await requireUser("attendance.self");
  const roles = await roleDirectory();
  const params = await searchParams;
  const viewOthers = can(user, "attendance.view");
  const manage = can(user, "attendance.manage");
  const tab = param(params, "tab") ?? (viewOthers ? "register" : "mine");
  const today = toDateInput();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(param(params, "day") ?? "") ? param(params, "day")! : today;
  const m = param(params, "month");
  const month = isMonthKey(m) && m <= monthKey() ? m : monthKey();
  /** HR edits everyone except themselves; Admin edits everyone. */
  const canEdit = (userId: string) => manage && (can(user, "people.editSelf") || userId !== user.id);

  /** ?market= narrows HR lists to one market (only offered to people who work on both). */
  const market = param(params, "market");
  const [mine, rules] = await Promise.all([getMyToday(user), getAttendanceRules(user.calendar)]);
  const calendarNote = user.markets.length > 1 || viewOthers ? ` · ${MARKETS.label(user.calendar)} calendar` : "";

  return (
    <>
      <PageHeader
        icon="attendance"
        title="Attendance"
        subtitle={`Office starts at ${rules.officeStart} · late after ${rules.lateGraceMinutes} min grace · under ${rules.halfDayBelowMinutes / 60} h worked = half day · weekly off: ${weeklyOffLabel(rules.weeklyOff)}${calendarNote}`}
      />
      {params.denied && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">You don&apos;t have access to that page.</p>}

      {/* Today — every employee checks in, takes breaks and checks out here */}
      <TodayAttendance record={mine} officeStart={rules.officeStart} />

      <Card padded={false}>
        <Tabs
          name="tab"
          tabs={[
            ...(viewOthers ? [{ value: "register", label: "Daily register" }, { value: "summary", label: "Monthly summary" }] : []),
            { value: "mine", label: "Calendar" },
            { value: "holidays", label: "Holidays" },
            ...(manage ? [{ value: "settings", label: "Settings" }] : []),
          ]}
        />
        {tab === "register" && viewOthers && <Register day={day} />}
        {tab === "summary" && viewOthers && <Summary />}
        {tab === "holidays" && <Holidays />}
        {tab === "settings" && manage && <Settings />}
        {(tab === "mine" || (!viewOthers && !["holidays", "settings"].includes(tab)) || (tab === "settings" && !manage)) && <CalendarView />}
      </Card>
    </>
  );

  // ---------------------------------------------------------------- Daily register
  async function Register({ day }: { day: string }) {
    const everyone = await getDailyRegister(user, day, market);
    // Totals cover everyone; the table shows one page.
    const pageRows = paginate(everyone, params);
    const rows = pageRows.data;
    const holidayNames = [...new Set(everyone.map((r) => r.holidayName).filter(Boolean))];
    const count = (kinds: string[]) => everyone.filter((r) => kinds.includes(r.kind)).length;
    const employees = everyone.filter((r) => canEdit(r._id)).map((r) => ({ value: r._id, label: `${r.name} (${r.employeeCode})` }));
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pr-5">
          <FilterBar filters={[{ name: "day", label: "Date", type: "date" }, ...marketFilter(user.markets)]} />
          {manage && (
            <div className="flex gap-2 py-2 pl-5">
              <ActionButton size="sm" variant="secondary" label="Add holiday" title="Add a company holiday" fields={holidayFields(day, user.markets)} action={{ url: "/api/attendance/holiday", submitLabel: "Add holiday" }} />
              <ActionButton size="sm" label="+ Mark attendance" fields={markAttendanceFields({ day }, employees)} action={{ url: "/api/attendance", method: "PUT", submitLabel: "Save" }} />
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4">
          <StatCard label="Present" value={count(["present", "half_day"])} icon="checkIn" tone="green" />
          <StatCard label="On leave / holiday" value={count(["paid_leave", "unpaid_leave", "holiday"])} icon="appointments" tone="blue" />
          <StatCard label="Absent" value={count(["absent"])} icon="lost" tone="red" />
          <StatCard label="Not marked" value={count(["unmarked"])} icon="inbox" tone="gray" hint={day === today ? "Not checked in yet" : undefined} />
        </div>
        <p className="px-5 pb-2 text-sm font-medium text-slate-700">
          {formatDay(day)}
          {holidayNames.map((h) => <Badge key={h} tone="teal">Holiday: {h}</Badge>)}
        </p>
        <DataTable
          rows={rows}
          empty="No active employees."
          columns={[
            { header: "Employee", cell: (r) => <Person name={r.name} sub={`${r.employeeCode}${r.team ? ` · ${r.team}` : ""}`} /> },
            { header: "Role", cell: (r) => <OptionBadge of={roles} value={r.role} /> },
            { header: "Calendar", cell: (r) => <OptionBadge of={MARKETS} value={r.market} /> },
            { header: "Status", cell: (r) => <DayBadge kind={r.kind} late={r.record?.late} /> },
            { header: "In", cell: (r) => formatTime(r.record?.checkIn) },
            { header: "Out", cell: (r) => formatTime(r.record?.checkOut) },
            { header: "Breaks", cell: (r) => (r.record?.breaks?.length ? <span>{r.record.breaks.length} · {formatMinutes(r.record.breakMinutes ?? 0)}{r.record.breaks.some((x) => !x.end) && <Badge tone="amber">On break</Badge>}</span> : "—") },
            { header: "Worked", cell: (r) => workedText(r.record) },
            {
              header: "Remarks",
              cell: (r) => (
                <span className="text-xs text-slate-500">
                  {r.record?.remarks}
                  {r.record?.source === "hr" && r.record.markedBy && <span className="block">by {r.record.markedBy.name}</span>}
                </span>
              ),
            },
            {
              header: "",
              cell: (r) => (
                <div className="flex flex-wrap gap-1.5">
                  {canEdit(r._id) && (
                    <ActionButton
                      size="sm"
                      variant="secondary"
                      label={r.record ? "Edit" : "Mark"}
                      title={`${r.name} · ${formatDay(day)}`}
                      fields={markAttendanceFields({ day, ...r.record })}
                      action={{ url: "/api/attendance", method: "PUT", extra: { user: r._id }, submitLabel: "Save" }}
                    />
                  )}
                  <Link className={buttonClass({ variant: "ghost", size: "sm" })} href={`/attendance?tab=mine&user=${r._id}&month=${day.slice(0, 7)}`}>Month</Link>
                </div>
              ),
            },
          ]}
        />
        <Pagination total={pageRows.total} page={pageRows.page} limit={pageRows.limit} params={params} basePath="/attendance" />
      </>
    );
  }

  // ---------------------------------------------------------------- Monthly summary
  async function Summary() {
    const pageRows = paginate(await getMonthlySummary(user, month, market), params);
    const rows = pageRows.data;
    const exportQs = `month=${month}${market ? `&market=${market}` : ""}`;
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <MonthNav month={month} params={params} basePath="/attendance" />
          <FilterBar filters={marketFilter(user.markets)} />
          <div className="flex gap-2">
            <a className={buttonClass({ variant: "secondary", size: "sm" })} href={`/api/attendance/export?${exportQs}&format=xlsx`}><Icon name="download" /> Excel</a>
            <a className={buttonClass({ variant: "ghost", size: "sm" })} href={`/api/attendance/export?${exportQs}&format=csv`}>CSV</a>
          </div>
        </div>
        <DataTable
          rows={rows}
          empty="No active employees."
          columns={[
            { header: "Employee", cell: (r) => <Person name={r.name} sub={`${r.employeeCode} · ${roles.label(r.role)}`} /> },
            { header: "Calendar", cell: (r) => <OptionBadge of={MARKETS} value={r.market} /> },
            { header: "Present", cell: (r) => r.summary.present },
            { header: "Half day", cell: (r) => r.summary.half_day },
            { header: "Absent", cell: (r) => (r.summary.absent ? <span className="font-medium text-rose-700">{r.summary.absent}</span> : 0) },
            { header: "Leave (paid / unpaid)", cell: (r) => `${r.summary.paid_leave} / ${r.summary.unpaid_leave}` },
            { header: "Holiday", cell: (r) => r.summary.holiday },
            { header: "Not marked", cell: (r) => (r.summary.unmarked ? <Badge tone="amber">{r.summary.unmarked}</Badge> : 0) },
            { header: "Late", cell: (r) => r.summary.late },
            { header: "Payable days", cell: (r) => <strong>{r.summary.payableDays} / {r.summary.daysInMonth}</strong> },
            {
              header: "",
              cell: (r) => (
                <div className="flex flex-wrap gap-1.5">
                  <Link className={buttonClass({ variant: "secondary", size: "sm" })} href={`/attendance?tab=mine&user=${r._id}&month=${month}`}>Calendar</Link>
                  {canEdit(r._id) && r.summary.unmarked > 0 && (
                    <ActionButton
                      size="sm"
                      variant="ghost"
                      label="Fill unmarked"
                      title={`${r.name}: ${r.summary.unmarked} unmarked days`}
                      fields={fillUnmarkedFields()}
                      action={{ url: "/api/attendance/fill", extra: { user: r._id, month }, submitLabel: "Fill days" }}
                    />
                  )}
                </div>
              ),
            },
          ]}
        />
        <Pagination total={pageRows.total} page={pageRows.page} limit={pageRows.limit} params={params} basePath="/attendance" />
        <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
          Payable days count present, paid leave, holidays, weekly offs and days still ahead; half day = ½. Absent, unpaid leave and past working days left unmarked are loss of pay.
        </p>
      </>
    );
  }

  // ---------------------------------------------------------------- Holiday calendar
  async function Holidays() {
    const y = Number(param(params, "year")) || Number(today.slice(0, 4));
    // Single-market people see company-wide holidays plus their market's; people on both can narrow with ?cal=.
    const cal = param(params, "cal") as HolidayScope | undefined;
    const scope: HolidayScope | undefined = cal && HOLIDAY_SCOPES.values.includes(cal) ? cal : undefined;
    const all = await listHolidays(y, user.markets);
    const rows = scope ? all.filter((h) => h.market === scope || (scope !== "all" && h.market === "all")) : all;
    const upcoming = rows.filter((h) => h.day >= today).length;
    const importFor: HolidayScope = scope ?? (user.markets.length === 1 ? user.markets[0] : "all");
    const holidayScopes = HOLIDAY_SCOPES.list.filter((s) => s.value === "all" || user.markets.includes(s.value));
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <div className="flex items-center gap-2">
            <Link className={buttonClass({ variant: "secondary", size: "sm" })} href={withParams("/attendance", params, { year: String(y - 1) })}><Icon name="prev" /></Link>
            <span className="min-w-28 text-center text-sm font-semibold">Holidays {y}</span>
            <Link className={buttonClass({ variant: "secondary", size: "sm" })} href={withParams("/attendance", params, { year: String(y + 1) })}><Icon name="next" /></Link>
            <span className="text-xs text-slate-500">{rows.length} holidays · {upcoming} upcoming</span>
          </div>
          {user.markets.length > 1 && <FilterBar filters={[{ name: "cal", label: "Calendar", type: "select", options: optionsOf({ list: holidayScopes }) }]} />}
          {manage && (
            <div className="flex flex-wrap items-start gap-2">
              <ActionButton size="sm" label="+ Add holiday" fields={holidayFields(today, user.markets, importFor)} action={{ url: "/api/attendance/holiday", submitLabel: "Add holiday" }} />
              <FileUpload url={`/api/attendance/holidays/import?market=${importFor}`} label={`Import Excel (${HOLIDAY_SCOPES.label(importFor).toLowerCase()})`} />
              <a className={buttonClass({ variant: "ghost", size: "sm" })} href="/api/attendance/holidays/import"><Icon name="download" /> Template</a>
            </div>
          )}
        </div>
        {manage && (
          <p className="border-b border-slate-100 bg-slate-50/60 px-5 py-2 text-xs text-slate-500">
            Excel import: columns <strong>Date</strong> and <strong>Holiday Name</strong> (dates like 2026-01-26 or 26-01-2026). Importing again updates names; nothing is duplicated. Holidays are paid days off for the calendar they belong to{user.markets.length > 1 ? " — pick a calendar above to import Domestic-only or International-only holidays" : ""}.
          </p>
        )}
        <DataTable
          rows={rows}
          empty={manage ? "No holidays yet — add them one by one or import an Excel list." : "No holidays published for this year yet."}
          columns={[
            { header: "Date", cell: (h) => <span className={h.day < today ? "text-slate-400" : "font-medium"}>{formatDay(h.day)}</span> },
            { header: "Holiday", cell: (h) => h.name },
            { header: "For", cell: (h) => <OptionBadge of={HOLIDAY_SCOPES} value={h.market} /> },
            { header: "", cell: (h) => (h.day >= today ? <Badge tone="teal">Upcoming</Badge> : <Badge>Past</Badge>) },
            ...(manage
              ? [{
                  header: " ",
                  cell: (h: (typeof rows)[number]) => (h.market === "all" ? user.markets.length < 2 : !user.markets.includes(h.market)) ? <span className="text-xs text-slate-400">Set by someone on both markets</span> : (
                    <div className="flex gap-1.5">
                      <ActionButton size="sm" variant="ghost" label="Rename" title={`Rename · ${formatDay(h.day)}`} fields={[{ name: "name", label: "Holiday name", required: true, maxLength: 100, defaultValue: h.name }]} action={{ url: "/api/attendance/holiday", extra: { day: h.day, market: h.market }, submitLabel: "Save" }} />
                      <ActionButton size="sm" variant="ghost" label="Remove" confirmText={`Remove ${h.name} (${formatDay(h.day)}) from the holiday calendar?`} action={{ url: `/api/attendance/holiday?id=${h._id}`, method: "DELETE", submitLabel: "Remove" }} />
                    </div>
                  ),
                }]
              : []),
          ]}
        />
      </>
    );
  }

  // ---------------------------------------------------------------- Settings (HR/Admin) — one work calendar per market
  async function Settings() {
    const calendars = await Promise.all(user.markets.map(async (m) => ({ market: m, rules: await getAttendanceRules(m) })));
    return (
      <div className="space-y-6 p-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Working days & timings</h2>
          <p className="text-xs text-slate-500">
            {calendars.length > 1 ? "Domestic and international staff each follow their own calendar (set per employee under Employee Management). " : ""}
            Weekly offs and holidays are paid days off and don&apos;t count against leave. Changes apply to attendance from now on, and to payroll when it is generated.
          </p>
        </div>
        {calendars.map(({ market: m, rules: r }) => {
          const workDays = 7 - r.weeklyOff.length;
          const items = [
            { label: "Working week", value: `${workDays} day${workDays === 1 ? "" : "s"}` },
            { label: "Weekly off", value: weeklyOffLabel(r.weeklyOff) },
            { label: "Office start", value: r.officeStart },
            { label: "Grace period", value: `${r.lateGraceMinutes} minutes` },
            { label: "Half day below", value: `${r.halfDayBelowMinutes / 60} hours worked` },
          ];
          return (
            <section key={m} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <OptionBadge of={MARKETS} value={m} /> {MARKETS.label(m)} calendar
                </h3>
                <ActionButton
                  size="sm"
                  label="Edit"
                  title={`${MARKETS.label(m)} calendar`}
                  columns={2}
                  fields={attendanceRulesFields(r)}
                  action={{ url: "/api/attendance/settings", method: "PUT", extra: { market: m }, submitLabel: "Save settings" }}
                />
              </div>
              <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                {items.map((i) => (
                  <div key={i.label} className="rounded-xl border border-slate-200 p-4">
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">{i.label}</dt>
                    <dd className="mt-1 text-lg font-semibold text-slate-900">{i.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          );
        })}
      </div>
    );
  }

  // ---------------------------------------------------------------- One employee's month
  async function CalendarView() {
    const target = viewOthers ? param(params, "user") ?? user.id : user.id;
    const data = await getEmployeeMonth(user, target, month);
    const self = target === user.id;
    return (
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{self ? "My attendance" : `${data.employee.name}'s attendance`}</h2>
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">{data.employee.employeeCode} · {roles.label(data.employee.role)} · <OptionBadge of={MARKETS} value={data.employee.market} /> calendar</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!self && <Link className="link text-sm" href={withParams("/attendance", params, { user: null })}>Back to mine</Link>}
            {canEdit(target) && (
              <ActionButton size="sm" variant="secondary" label="Mark a day" title={`Mark attendance · ${data.employee.name}`} fields={markAttendanceFields({ day: month === monthKey() ? today : `${month}-01` })} action={{ url: "/api/attendance", method: "PUT", extra: { user: target }, submitLabel: "Save" }} />
            )}
            <MonthNav month={month} params={params} basePath="/attendance" />
          </div>
        </div>
        <SummaryStrip summary={data.summary} />
        <AttendanceCalendar days={data.days} />
      </div>
    );
  }
}

import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { roleDirectory } from "@/services/role.service";
import { LEAVE_ACCRUALS, LEAVE_STATUSES, MARKETS, calendarOf } from "@/lib/constants";
import { formatDate, formatDay, isMonthKey, monthKey, toDateInput } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { param, withParams } from "@/lib/query";
import {
  countPendingApprovals,
  getBalances,
  balancesPage,
  listApprovals,
  listLeaveTypes,
  listMyLeaves,
  listTeamLeavesPage,
  type LeaveRow,
  type LeaveTypeRow,
} from "@/services/leave.service";
import { Card, PageHeader } from "@/components/ui/Card";
import { Badge, OptionBadge } from "@/components/ui/Badge";
import { Person } from "@/components/ui/Avatar";
import { buttonClass } from "@/components/ui/Button";
import { DataTable, Pagination } from "@/components/ui/DataTable";
import { Icon } from "@/components/ui/Icon";
import { ActionButton } from "@/components/forms/ActionButton";
import { FilterBar, Tabs } from "@/components/forms/FilterBar";
import { adjustLeaveFields, leaveDecisionFields, leaveTypeFields, marketFilter } from "@/components/forms/definitions";
import { MonthNav } from "@/components/hr/attendance-ui";
import { LeaveSummary } from "@/components/hr/LeaveSummary";

export const metadata = { title: "Leaves" };

const dates = (r: LeaveRow) => (
  <span>
    {formatDay(r.from)}
    {r.to !== r.from && <> → {formatDay(r.to)}</>}
    <span className="block text-xs text-slate-500">{r.halfDay ? "Half day" : `${r.days} day${r.days === 1 ? "" : "s"}`}{r.paid ? "" : " · unpaid"}</span>
  </span>
);

export default async function LeavesPage({ searchParams }: PageProps<"/leaves">) {
  const user = await requireUser("leave.self");
  const roles = await roleDirectory();
  const params = await searchParams;
  const approve = can(user, "leave.approve");
  const manage = can(user, "leave.manage");
  const tab = param(params, "tab") ?? "mine";
  const year = Number(param(params, "year")) || Number(toDateInput().slice(0, 4));
  const m = param(params, "month");
  const month = isMonthKey(m) ? m : monthKey();

  const allTypes = await listLeaveTypes();
  const activeTypes = allTypes.filter((t) => t.active);
  const [balances, pending] = await Promise.all([getBalances(user._id, year, activeTypes), countPendingApprovals(user)]);
  const typeOf = (key: string) => allTypes.find((t) => t.key === key);
  const typeBadge = (r: LeaveRow) => {
    const t = typeOf(r.type);
    return <Badge tone={t?.tone ?? "gray"}>{t?.code ?? r.type.toUpperCase()}</Badge>;
  };
  const employeeCol = { header: "Employee", cell: (r: LeaveRow) => <Person name={r.user?.name} sub={`${r.user?.employeeCode ?? ""} · ${r.leaveCode}`} /> };
  /** ?market= narrows HR lists to one market (people on both markets only). */
  const market = param(params, "market");
  const marketQs = market ? `&market=${market}` : "";
  const calendarCol = { header: "Calendar", cell: (r: LeaveRow) => <OptionBadge of={MARKETS} value={calendarOf(r.user ?? {})} /> };

  return (
    <>
      <PageHeader icon="leave" title="Leaves" subtitle="Apply for leave, track approvals, balances and the leave policy." />
      <LeaveSummary balances={balances} types={activeTypes} pendingApprovals={tab === "approvals" ? 0 : pending} />
      <Card padded={false}>
        <Tabs
          name="tab"
          tabs={[
            { value: "mine", label: "My leaves" },
            ...(approve
              ? [
                  { value: "approvals", label: "Approvals", count: pending },
                  { value: "calendar", label: "Team calendar" },
                  { value: "balances", label: "Balances" },
                ]
              : []),
            { value: "policy", label: "Leave policy" },
          ]}
        />
        {tab === "approvals" && approve ? <Approvals /> : tab === "calendar" && approve ? <TeamCalendar /> : tab === "balances" && approve ? <Balances /> : tab === "policy" ? <Policy /> : <Mine />}
      </Card>
    </>
  );

  // ---------------------------------------------------------------- My leaves
  async function Mine() {
    const rows = await listMyLeaves(user, year);
    return (
      <>
        <YearNav />
        <DataTable
          rows={rows}
          empty="No leave applications this year."
          columns={[
            { header: "Request", cell: (r) => <span className="font-mono text-xs">{r.leaveCode}</span> },
            { header: "Type", cell: typeBadge },
            { header: "Dates", cell: dates },
            { header: "Reason", cell: (r) => <span className="text-sm">{r.reason}</span> },
            { header: "Status", cell: (r) => <OptionBadge of={LEAVE_STATUSES} value={r.status} /> },
            {
              header: "Decision",
              cell: (r) => (
                <span className="text-xs text-slate-500">
                  {r.decidedBy ? `${r.decidedBy.name} · ${formatDate(r.decidedAt)}` : r.status === "pending" ? `Waiting for ${r.approver?.name ?? "HR"}` : ""}
                  {r.comment && <span className="block italic">“{r.comment}”</span>}
                </span>
              ),
            },
            {
              header: "",
              cell: (r) =>
                r.status === "pending" && (
                  <ActionButton size="sm" variant="ghost" label="Cancel" confirmText={`Cancel leave request ${r.leaveCode}?`} action={{ url: `/api/leaves/${r._id}`, method: "PATCH", extra: { action: "cancel" }, submitLabel: "Cancel request" }} />
                ),
            },
          ]}
        />
      </>
    );
  }

  // ---------------------------------------------------------------- Approvals
  async function Approvals() {
    const result = await listApprovals(user, params);
    const rows = result.data;
    return (
      <>
      <DataTable
        rows={rows}
        empty="No leave requests waiting for you. 🎉"
        columns={[
          employeeCol,
          calendarCol,
          { header: "Type", cell: typeBadge },
          { header: "Dates", cell: dates },
          { header: "Reason", cell: (r) => <span className="text-sm">{r.reason}</span> },
          { header: "Applied", cell: (r) => <span className="text-xs text-slate-500">{formatDate(r.createdAt)}</span> },
          {
            header: "",
            cell: (r) => (
              <div className="flex flex-wrap gap-1.5">
                <ActionButton size="sm" label="Approve" title={`Approve ${r.leaveCode} · ${r.user?.name}`} fields={leaveDecisionFields(false)} action={{ url: `/api/leaves/${r._id}`, method: "PATCH", extra: { action: "approve" }, submitLabel: "Approve" }} />
                <ActionButton size="sm" variant="secondary" label="Reject" title={`Reject ${r.leaveCode} · ${r.user?.name}`} fields={leaveDecisionFields(true)} action={{ url: `/api/leaves/${r._id}`, method: "PATCH", extra: { action: "reject" }, submitLabel: "Reject" }} />
              </div>
            ),
          },
        ]}
      />
      <Pagination total={result.total} page={result.page} limit={result.limit} params={params} basePath="/leaves" />
      </>
    );
  }

  // ---------------------------------------------------------------- Team calendar
  async function TeamCalendar() {
    const result = await listTeamLeavesPage(user, month, market, params);
    const rows = result.data;
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <MonthNav month={month} params={params} basePath="/leaves" />
          <FilterBar filters={marketFilter(user.markets)} />
          <a className={buttonClass({ variant: "secondary", size: "sm" })} href={`/api/leaves/export?report=leaves&month=${month}${marketQs}&format=xlsx`}><Icon name="download" /> Monthly leave report</a>
        </div>
        <DataTable
          rows={rows}
          empty="Nobody has leave this month."
          columns={[
            employeeCol,
            calendarCol,
            { header: "Type", cell: typeBadge },
            { header: "Dates", cell: dates },
            { header: "Status", cell: (r) => <OptionBadge of={LEAVE_STATUSES} value={r.status} /> },
            { header: "Reason", cell: (r) => <span className="text-sm">{r.reason}</span> },
            {
              header: "",
              cell: (r) =>
                manage && r.status === "approved" && (can(user, "people.editSelf") || r.user?._id !== user.id) && (
                  <ActionButton size="sm" variant="ghost" label="Revoke" title={`Cancel approved leave ${r.leaveCode}`} fields={[{ name: "comment", label: "Reason", type: "textarea", required: true, minLength: 3, maxLength: 500 }]} action={{ url: `/api/leaves/${r._id}`, method: "PATCH", extra: { action: "cancel" }, submitLabel: "Cancel leave" }} />
                ),
            },
          ]}
        />
        <Pagination total={result.total} page={result.page} limit={result.limit} params={params} basePath="/leaves" />
      </>
    );
  }

  // ---------------------------------------------------------------- Balances
  async function Balances() {
    const result = await balancesPage(user, year, market, params);
    const rows = result.data;
    const employees = rows.filter((r) => can(user, "people.editSelf") || r._id !== user.id).map((r) => ({ value: r._id, label: `${r.name} (${r.employeeCode})` }));
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pr-5">
          <YearNav />
          <FilterBar filters={marketFilter(user.markets)} />
          <div className="flex flex-wrap gap-2 py-2 pl-5">
            {manage && <ActionButton size="sm" label="Adjust balance" columns={2} fields={adjustLeaveFields(activeTypes, employees, year)} action={{ url: "/api/leaves/adjust", submitLabel: "Save" }} />}
            <a className={buttonClass({ variant: "ghost", size: "sm" })} href={`/api/leaves/export?report=balances&year=${year}${marketQs}&format=xlsx`}><Icon name="download" /> Excel</a>
          </div>
        </div>
        <DataTable
          rows={rows}
          empty="No active employees."
          columns={[
            { header: "Employee", cell: (r) => <Person name={r.name} sub={`${r.employeeCode} · ${roles.label(r.role)}`} /> },
            { header: "Calendar", cell: (r) => <OptionBadge of={MARKETS} value={r.market} /> },
            ...activeTypes.map((t) => ({
              header: t.code,
              cell: (r: (typeof rows)[number]) => {
                const b = r.balances.find((x) => x.type === t.key);
                if (!b) return "—";
                return b.available != null ? (
                  <span>
                    <strong>{b.available}</strong> / {(b.entitled ?? 0) + b.carriedForward + b.adjusted}
                    <span className="block text-xs text-slate-500">
                      {b.used} used{b.pending ? ` · ${b.pending} pending` : ""}
                      {b.carriedForward ? ` · ${b.carriedForward} c/f` : ""}
                      {b.adjusted ? ` · ${b.adjusted > 0 ? "+" : ""}${b.adjusted} adj.` : ""}
                    </span>
                  </span>
                ) : (
                  <span>{b.used} taken{b.pending ? <span className="block text-xs text-slate-500">{b.pending} pending</span> : null}</span>
                );
              },
            })),
            {
              header: "",
              cell: (r) =>
                manage && (can(user, "people.editSelf") || r._id !== user.id) && (
                  <ActionButton size="sm" variant="ghost" label="Adjust" title={`Adjust balance · ${r.name}`} columns={2} fields={adjustLeaveFields(activeTypes, [], year, r._id)} action={{ url: "/api/leaves/adjust", extra: { user: r._id }, submitLabel: "Save" }} />
                ),
            },
          ]}
        />
        <Pagination total={result.total} page={result.page} limit={result.limit} params={params} basePath="/leaves" />
      </>
    );
  }

  // ---------------------------------------------------------------- Leave policy (types and rules)
  function Policy() {
    const rows = manage ? allTypes : activeTypes;
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <p className="text-sm text-slate-600">
            {manage
              ? "Add your own leave types and set the rules for each. Changes apply to new requests; past requests keep the rules they were applied under."
              : "Leave types available to you and the rules for each."}
          </p>
          {manage && <ActionButton label="+ Add leave type" title="New leave type" columns={2} fields={leaveTypeFields()} action={{ url: "/api/leaves/types", submitLabel: "Create leave type" }} />}
        </div>
        <DataTable
          rows={rows}
          empty="No leave types yet."
          columns={[
            {
              header: "Leave type",
              cell: (t: LeaveTypeRow) => (
                <span className="flex items-start gap-2">
                  <Badge tone={t.tone}>{t.code}</Badge>
                  <span>
                    <span className="block font-medium">{t.name}</span>
                    {t.description && <span className="block text-xs text-slate-500">{t.description}</span>}
                  </span>
                </span>
              ),
            },
            { header: "Pay", cell: (t) => (t.paid ? <Badge tone="green">Paid</Badge> : <Badge tone="red">Unpaid</Badge>) },
            { header: "Per year", cell: (t) => (t.quota == null ? "No limit" : <span><strong>{t.quota}</strong> days<span className="block text-xs text-slate-500">{LEAVE_ACCRUALS.label(t.accrual)}</span></span>) },
            { header: "Carry forward", cell: (t) => (t.carryForwardMax ? `Up to ${t.carryForwardMax}` : "—") },
            {
              header: "Rules",
              cell: (t) => (
                <span className="text-xs text-slate-600">
                  {[
                    t.minNoticeDays ? `${t.minNoticeDays} days notice` : "No notice needed",
                    t.backdateDays ? `past ${t.backdateDays} days allowed` : "future dates only",
                    t.maxConsecutiveDays ? `max ${t.maxConsecutiveDays} days at a time` : null,
                    t.allowHalfDay ? "half days OK" : "no half days",
                    t.includeOffDays ? "weekends/holidays counted" : "weekends/holidays not counted",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              ),
            },
            ...(manage
              ? [
                  { header: "Status", cell: (t: LeaveTypeRow) => (t.active ? <Badge tone="green" dot>Active</Badge> : <Badge dot>Inactive</Badge>) },
                  {
                    header: "",
                    cell: (t: LeaveTypeRow) => (
                      <div className="flex flex-wrap gap-1.5">
                        <ActionButton size="sm" variant="secondary" label="Edit" title={`Edit ${t.name}`} columns={2} fields={leaveTypeFields(t)} action={{ url: `/api/leaves/types/${t._id}`, method: "PATCH", submitLabel: "Save changes" }} />
                        <ActionButton size="sm" variant="ghost" label="Delete" confirmText={`Delete ${t.name}? Only possible if nobody has used it — otherwise untick "Active" instead.`} action={{ url: `/api/leaves/types/${t._id}`, method: "DELETE", submitLabel: "Delete" }} />
                      </div>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </>
    );
  }

  function YearNav() {
    const link = buttonClass({ variant: "secondary", size: "sm" });
    return (
      <div className="flex items-center gap-2 px-5 py-3">
        <Link className={link} href={withParams("/leaves", params, { year: String(year - 1) })} aria-label="Previous year"><Icon name="prev" /></Link>
        <span className="min-w-16 text-center text-sm font-semibold">{year}</span>
        <Link className={link} href={withParams("/leaves", params, { year: String(year + 1) })} aria-label="Next year"><Icon name="next" /></Link>
      </div>
    );
  }
}

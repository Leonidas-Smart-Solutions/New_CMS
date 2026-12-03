import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { roleDirectory } from "@/services/role.service";
import { MARKETS, PAYSLIP_STATUSES } from "@/lib/constants";
import { formatCurrency, formatDate, formatMonthKey, isMonthKey, monthKey } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { paginate, param } from "@/lib/query";
import { listPayslips, listSalaries, marketOfPerson, payrollTotals } from "@/services/payroll.service";
import { Card, EmptyState, PageHeader, StatCard } from "@/components/ui/Card";
import { Badge, OptionBadge } from "@/components/ui/Badge";
import { Person } from "@/components/ui/Avatar";
import { buttonClass } from "@/components/ui/Button";
import { DataTable, Pagination } from "@/components/ui/DataTable";
import { Icon } from "@/components/ui/Icon";
import { ActionButton } from "@/components/forms/ActionButton";
import { FilterBar, Tabs } from "@/components/forms/FilterBar";
import { adjustPayslipFields, marketFilter, salaryFields } from "@/components/forms/definitions";
import { MonthNav } from "@/components/hr/attendance-ui";

export const metadata = { title: "Payroll" };

export default async function PayrollPage({ searchParams }: PageProps<"/payroll">) {
  const user = await requireUser("payroll.self");
  const roles = await roleDirectory();
  const params = await searchParams;
  const viewOthers = can(user, "payroll.view");
  const manage = can(user, "payroll.manage");
  const tab = viewOthers ? param(params, "tab") ?? "payslips" : "mine";
  const m = param(params, "month");
  const month = isMonthKey(m) && m <= monthKey() ? m : monthKey();
  /** HR handles everyone's pay except their own; Admin handles everyone's. */
  const canEdit = (userId?: string) => manage && !!userId && (can(user, "people.editSelf") || userId !== user.id);
  /** ?market= narrows the lists (people on both markets only). Payroll runs always cover all of the HR person's markets. */
  const market = param(params, "market");
  const whose = user.markets.length === 1 ? `${MARKETS.label(user.markets[0]).toLowerCase()} ` : "";
  const calendarCol = { header: "Calendar", cell: (r: { workMarket?: string | null; calendar?: string | null } | null | undefined) => <OptionBadge of={MARKETS} value={marketOfPerson(r)} /> };

  return (
    <>
      <PageHeader
        icon="payroll"
        title="Payroll"
        subtitle={viewOthers ? (manage ? "Set salaries, generate monthly payslips from attendance, and mark them paid." : "Your team's salaries and payslips (read-only).") : "Your payslips."}
      />
      <Card padded={false}>
        {viewOthers && (
          <Tabs
            name="tab"
            tabs={[
              { value: "payslips", label: "Monthly payroll" },
              { value: "salaries", label: "Salary structures" },
              { value: "mine", label: "My payslips" },
            ]}
          />
        )}
        {tab === "payslips" && viewOthers && <MonthlyPayroll />}
        {tab === "salaries" && viewOthers && <Salaries />}
        {(tab === "mine" || !viewOthers) && <MyPayslips />}
      </Card>
    </>
  );

  // ---------------------------------------------------------------- Monthly payroll
  async function MonthlyPayroll() {
    const all = await listPayslips(user, { month, market });
    // Totals and the draft count cover the whole month; the table shows one page.
    const totals = payrollTotals(all);
    const drafts = all.filter((r) => r.status === "draft").length;
    const pageRows = paginate(all, params);
    const rows = pageRows.data;
    const isCurrent = month === monthKey();
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <MonthNav month={month} params={params} basePath="/payroll" />
          <FilterBar filters={marketFilter(user.markets)} />
          <div className="flex flex-wrap gap-2">
            {manage && (
              <ActionButton
                size="sm"
                label={all.length ? "Recalculate drafts" : "Generate payroll"}
                title={`Payroll · ${formatMonthKey(month)}`}
                confirmText={`Create draft payslips for ${formatMonthKey(month)} for all your ${whose}employees from their salary and attendance (each on their own work calendar)? Existing drafts are recalculated (bonus and deductions kept); paid payslips are not changed.${isCurrent ? " This month isn't over yet — the remaining days are counted as worked, so recalculate at month end." : ""}`}
                action={{ url: "/api/payroll", extra: { action: "generate", month }, submitLabel: "Generate" }}
              />
            )}
            {manage && drafts > 0 && (
              <ActionButton size="sm" variant="secondary" label={`Mark all paid (${drafts})`} confirmText={`Mark ${drafts} draft payslips for ${formatMonthKey(month)} as paid? Each employee is notified.`} action={{ url: "/api/payroll", extra: { action: "pay_all", month }, submitLabel: "Mark paid" }} />
            )}
            {all.length > 0 && (
              <a className={buttonClass({ variant: "ghost", size: "sm" })} href={`/api/payroll/export?month=${month}${market ? `&market=${market}` : ""}&format=xlsx`}><Icon name="download" /> Excel</a>
            )}
          </div>
        </div>
        {all.length > 0 && (
          <div className="grid grid-cols-2 gap-3 p-5 lg:grid-cols-4">
            <StatCard label="Employees" value={totals.employees} icon="employees" hint={`${totals.paid} paid · ${totals.employees - totals.paid} draft`} />
            <StatCard label="Gross earned" value={formatCurrency(totals.gross)} icon="rupee" tone="blue" hint="After loss of pay, incl. bonus" />
            <StatCard label="Deductions" value={formatCurrency(totals.deductions)} icon="lost" tone="red" />
            <StatCard label="Net payout" value={formatCurrency(totals.net)} icon="payroll" tone="green" />
          </div>
        )}
        <DataTable
          rows={rows}
          empty={manage ? <>No payslips for {formatMonthKey(month)} yet. Set salaries in <strong>Salary structures</strong>, then click <strong>Generate payroll</strong>.</> : `No payslips for ${formatMonthKey(month)} yet.`}
          columns={[
            { header: "Employee", cell: (r) => <Person name={r.user?.name} sub={`${r.user?.employeeCode ?? ""} · ${r.payslipCode}`} /> },
            { header: "Calendar", cell: (r) => calendarCol.cell(r.user) },
            { header: "Payable days", cell: (r) => <span>{r.payableDays} / {r.daysInMonth}{r.lopDays > 0 && <span className="block text-xs text-rose-600">{r.lopDays} LOP</span>}</span> },
            { header: "Monthly gross", cell: (r) => formatCurrency(r.grossSalary) },
            { header: "Loss of pay", cell: (r) => (r.lopDeduction ? <span className="text-rose-700">−{formatCurrency(r.lopDeduction)}</span> : "—") },
            { header: "Bonus", cell: (r) => (r.bonus ? <span className="text-emerald-700">+{formatCurrency(r.bonus)}</span> : "—") },
            { header: "Deductions", cell: (r) => `−${formatCurrency(r.totalDeductions)}` },
            { header: "Net pay", cell: (r) => <strong>{formatCurrency(r.netPay)}</strong> },
            { header: "Status", cell: (r) => <OptionBadge of={PAYSLIP_STATUSES} value={r.status} /> },
            {
              header: "",
              cell: (r) => (
                <div className="flex flex-wrap gap-1.5">
                  <Link className={buttonClass({ variant: "secondary", size: "sm" })} href={`/payroll/${r._id}`}>View</Link>
                  {r.status === "draft" && canEdit(r.user?._id) && (
                    <>
                      <ActionButton size="sm" variant="ghost" label="Adjust" title={`Adjust · ${r.user?.name}`} fields={adjustPayslipFields(r)} action={{ url: `/api/payroll/${r._id}`, method: "PATCH", extra: { action: "adjust" }, submitLabel: "Save" }} />
                      <ActionButton size="sm" variant="ghost" label="Mark paid" confirmText={`Mark ${r.user?.name}'s salary of ${formatCurrency(r.netPay)} as paid? They will be notified.`} action={{ url: `/api/payroll/${r._id}`, method: "PATCH", extra: { action: "pay" }, submitLabel: "Mark paid" }} />
                    </>
                  )}
                  {r.status === "paid" && can(user, "payroll.reopenPaid") && (
                    <ActionButton size="sm" variant="ghost" label="Reopen" confirmText="Move this payslip back to draft so it can be corrected?" action={{ url: `/api/payroll/${r._id}`, method: "PATCH", extra: { action: "reopen" }, submitLabel: "Reopen" }} />
                  )}
                </div>
              ),
            },
          ]}
        />
        <Pagination total={pageRows.total} page={pageRows.page} limit={pageRows.limit} params={params} basePath="/payroll" />
      </>
    );
  }

  // ---------------------------------------------------------------- Salary structures
  async function Salaries() {
    const all = await listSalaries(user, market);
    const missing = all.filter((r) => !r.structure).length;
    const pageRows = paginate(all, params);
    const rows = pageRows.data;
    return (
      <>
        {user.markets.length > 1 && <div className="border-b border-slate-100"><FilterBar filters={marketFilter(user.markets)} /></div>}
        {missing > 0 && (
          <p className="border-b border-amber-100 bg-amber-50 px-5 py-2.5 text-sm text-amber-800">
            {missing} employee{missing > 1 ? "s have" : " has"} no salary set — they will be skipped when payroll is generated.
          </p>
        )}
        <DataTable
          rows={rows}
          empty="No active employees."
          columns={[
            { header: "Employee", cell: (r) => <Person name={r.name} sub={`${r.employeeCode}${r.team ? ` · ${r.team.name}` : ""}`} /> },
            { header: "Role", cell: (r) => <OptionBadge of={roles} value={r.role} /> },
            { header: "Calendar", cell: (r) => calendarCol.cell(r) },
            { header: "Basic", cell: (r) => (r.structure ? formatCurrency(r.structure.basic) : <Badge tone="amber">Not set</Badge>) },
            { header: "Gross / month", cell: (r) => (r.structure ? formatCurrency(r.gross) : "—") },
            { header: "Fixed deductions", cell: (r) => (r.structure ? formatCurrency(r.fixedDeductions) : "—") },
            { header: "Take-home (full month)", cell: (r) => (r.structure ? <strong>{formatCurrency(r.gross - r.fixedDeductions)}</strong> : "—") },
            { header: "Effective from", cell: (r) => formatDate(r.structure?.effectiveFrom) },
            {
              header: "",
              cell: (r) =>
                canEdit(r._id) && (
                  <ActionButton
                    size="sm"
                    variant={r.structure ? "secondary" : "primary"}
                    label={r.structure ? "Edit salary" : "Set salary"}
                    title={`Salary · ${r.name}`}
                    columns={2}
                    fields={salaryFields(r.structure ?? {})}
                    action={{ url: `/api/payroll/salary/${r._id}`, method: "PUT", submitLabel: "Save salary" }}
                  />
                ),
            },
          ]}
        />
        <Pagination total={pageRows.total} page={pageRows.page} limit={pageRows.limit} params={params} basePath="/payroll" />
      </>
    );
  }

  // ---------------------------------------------------------------- Own payslips
  async function MyPayslips() {
    const rows = await listPayslips(user, { mine: true });
    if (!rows.length) return <EmptyState icon="payroll">No payslips yet. They appear here once HR marks your salary as paid.</EmptyState>;
    return (
      <DataTable
        rows={rows}
        columns={[
          { header: "Month", cell: (r) => <span className="font-medium">{formatMonthKey(r.month)}</span> },
          { header: "Payable days", cell: (r) => `${r.payableDays} / ${r.daysInMonth}` },
          { header: "Net pay", cell: (r) => <strong>{formatCurrency(r.netPay)}</strong> },
          { header: "Paid on", cell: (r) => formatDate(r.paidAt) },
          { header: "", cell: (r) => <Link className={buttonClass({ variant: "secondary", size: "sm" })} href={`/payroll/${r._id}`}>View payslip</Link> },
        ]}
      />
    );
  }
}

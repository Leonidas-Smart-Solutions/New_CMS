import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { roleDirectory } from "@/services/role.service";
import { PAYSLIP_STATUSES, SALARY_DEDUCTIONS, SALARY_EARNINGS } from "@/lib/constants";
import { AppError } from "@/lib/errors";
import { formatCurrency, formatDate, formatMonthKey } from "@/lib/dates";
import { getPayslip } from "@/services/payroll.service";
import { Card } from "@/components/ui/Card";
import { OptionBadge } from "@/components/ui/Badge";
import { PrintButton } from "@/components/hr/PrintButton";

export const metadata = { title: "Payslip" };

const appName = process.env.NEXT_PUBLIC_APP_NAME ?? "CRM Portal";

export default async function PayslipPage({ params }: PageProps<"/payroll/[id]">) {
  const user = await requireUser("payroll.self");
  const roles = await roleDirectory();
  const { id } = await params;
  const p = await getPayslip(user, id).catch((e) => {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  });
  const a = p.attendance;

  const row = (label: string, value: React.ReactNode, strong = false) => (
    <div key={label} className={`flex justify-between gap-4 py-1.5 text-sm ${strong ? "border-t border-slate-200 font-semibold" : ""}`}>
      <span className={strong ? "text-slate-900" : "text-slate-600"}>{label}</span>
      <span className="text-right tabular-nums">{value}</span>
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between print:hidden">
        <Link href="/payroll" className="link text-sm">← Back to payroll</Link>
        <PrintButton />
      </div>

      <Card>
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-lg font-semibold text-slate-900">{appName}</p>
            <p className="text-sm text-slate-500">Payslip for {formatMonthKey(p.month)}</p>
          </div>
          <div className="text-right text-sm">
            <p className="font-mono text-slate-700">{p.payslipCode}</p>
            <OptionBadge of={PAYSLIP_STATUSES} value={p.status} />
            {p.paidAt && <p className="mt-1 text-xs text-slate-500">Paid on {formatDate(p.paidAt)}</p>}
          </div>
        </header>

        <section className="grid gap-x-8 gap-y-1 border-b border-slate-200 py-4 text-sm sm:grid-cols-2">
          {row("Employee", p.user?.name)}
          {row("Employee code", p.user?.employeeCode)}
          {row("Role", roles.label(p.user?.role))}
          {row("Designation", p.user?.designation || "—")}
          {row("Days in month", p.daysInMonth)}
          {row("Payable days", p.payableDays)}
          {row("Loss-of-pay days", p.lopDays)}
          {row("Present / half day", `${a?.present ?? 0} / ${a?.half_day ?? 0}`)}
          {row("Leave (paid / unpaid)", `${a?.paid_leave ?? 0} / ${a?.unpaid_leave ?? 0}`)}
          {row("Absent / not marked", `${a?.absent ?? 0} / ${a?.unmarked ?? 0}`)}
        </section>

        <section className="grid gap-8 py-4 sm:grid-cols-2">
          <div>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Earnings</h3>
            {SALARY_EARNINGS.map((e) =>
              row(
                e.label,
                <>
                  {formatCurrency(p.earnings?.[e.key])}
                  {p.structure?.[e.key] !== p.earnings?.[e.key] && <span className="block text-xs text-slate-400">of {formatCurrency(p.structure?.[e.key])}</span>}
                </>,
              ),
            )}
            {p.bonus > 0 && row("Bonus / incentive", formatCurrency(p.bonus))}
            {row("Total earnings", formatCurrency(p.earnedGross + p.bonus), true)}
          </div>
          <div>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Deductions</h3>
            {SALARY_DEDUCTIONS.filter((d) => p.deductions?.[d.key]).map((d) => row(d.label, formatCurrency(p.deductions[d.key])))}
            {p.extraDeduction > 0 && row("One-off deduction", formatCurrency(p.extraDeduction))}
            {row("Total deductions", formatCurrency(p.totalDeductions), true)}
            {p.lopDeduction > 0 && (
              <p className="mt-2 text-xs text-slate-500">
                Loss of pay of {formatCurrency(p.lopDeduction)} for {p.lopDays} day{p.lopDays === 1 ? "" : "s"} is already reflected in earnings.
              </p>
            )}
          </div>
        </section>

        <div className="flex items-center justify-between rounded-xl bg-accent px-5 py-4 text-snow">
          <span className="text-sm">Net pay</span>
          <span className="text-2xl font-semibold tabular-nums">{formatCurrency(p.netPay)}</span>
        </div>
        {p.remarks && <p className="mt-3 text-sm text-slate-600">Note: {p.remarks}</p>}
        <p className="mt-4 text-xs text-slate-400">
          Monthly gross {formatCurrency(p.grossSalary)} × {p.payableDays} payable ÷ {p.daysInMonth} days. This is a system-generated payslip.
        </p>
      </Card>
    </div>
  );
}

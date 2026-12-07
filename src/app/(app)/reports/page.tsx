import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { formatCurrency } from "@/lib/dates";
import type { Column } from "@/lib/excel";
import { param } from "@/lib/query";
import { REPORT_LIST, runReport } from "@/services/report.service";
import { getSettingLists } from "@/services/settings.service";
import { teamOptions, userOptions } from "@/services/user.service";
import { Card, PageHeader } from "@/components/ui/Card";
import { buttonClass } from "@/components/ui/Button";
import { Chart } from "@/components/ui/Chart";
import { DataTable } from "@/components/ui/DataTable";
import { FilterBar, type FilterConfig } from "@/components/forms/FilterBar";
import { marketFilter, toOptions } from "@/components/forms/definitions";

export const metadata = { title: "Reports" };

function formatCell(value: unknown, format?: Column["format"]) {
  if (value == null || value === "") return "—";
  if (format === "percent") return `${(Number(value) * 100).toFixed(1)}%`;
  if (format === "currency") return formatCurrency(Number(value));
  if (format === "number") return Number(value).toLocaleString("en-IN");
  return String(value);
}

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const user = await requireUser("reports.view");
  const params = await searchParams;
  const type = param(params, "type") ?? REPORT_LIST[0].key;

  const [report, lists, people, teams] = await Promise.all([
    runReport(user, type, params),
    getSettingLists(),
    userOptions(user, "leads.receive", "followups.receive"),
    user.scope === "all" ? teamOptions(user) : Promise.resolve([]),
  ]);

  const filters: FilterConfig[] = [
    { name: "from", label: "From", type: "date" },
    { name: "to", label: "To", type: "date" },
    ...marketFilter(user.markets),
    ...(teams.length ? [{ name: "team", label: "Team", type: "select" as const, options: teams }] : []),
    { name: "employee", label: "Employee", type: "select", options: people },
    { name: "source", label: "Lead source", type: "select", options: toOptions(lists.lead_sources) },
  ];

  const exportQuery = new URLSearchParams({ ...(params as Record<string, string>), from: report.from, to: report.to });
  exportQuery.delete("type");

  return (
    <>
      <PageHeader
        title="Reports"
        icon="reports"
        subtitle={`${report.title} · ${report.from} to ${report.to}`}
        actions={
          <>
            <a className={buttonClass({ variant: "secondary" })} href={`/api/reports/${type}?${exportQuery}&format=xlsx`}>Export Excel</a>
            <a className={buttonClass({ variant: "secondary" })} href={`/api/reports/${type}?${exportQuery}&format=csv`}>Export CSV</a>
          </>
        }
      />
      <div className="grid gap-5 lg:grid-cols-4">
        <Card title="Reports" padded={false} className="lg:col-span-1">
          <nav className="flex flex-col p-2">
            {REPORT_LIST.map((r) => {
              const next = new URLSearchParams(params as Record<string, string>);
              next.set("type", r.key);
              return (
                <Link key={r.key} href={`/reports?${next}`} className={`rounded-lg px-3 py-2 text-sm ${r.key === type ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-50"}`}>
                  {r.title}
                </Link>
              );
            })}
          </nav>
        </Card>

        <div className="space-y-5 lg:col-span-3">
          <Card padded={false}>
            <FilterBar filters={filters} />
            {report.summary && (
              <div className="grid grid-cols-2 gap-px bg-slate-100 sm:grid-cols-3 lg:grid-cols-6">
                {report.summary.map((s) => (
                  <div key={s.label} className="bg-white p-3">
                    <p className="truncate text-xs text-slate-500">{s.label}</p>
                    <p className="text-lg font-semibold">{s.value}</p>
                  </div>
                ))}
              </div>
            )}
            {report.chart && report.rows.length > 0 && (
              <div className="border-t border-slate-100 p-4">
                <Chart spec={report.chart} data={report.rows} />
              </div>
            )}
          </Card>
          <Card title={report.title} padded={false}>
            <DataTable
              rows={report.rows.map((r, i) => ({ ...r, _id: String(i) }))}
              empty="No data for this period."
              columns={report.columns.map((c) => ({ header: c.label, cell: (r: Record<string, unknown>) => formatCell(r[c.key], c.format) }))}
            />
          </Card>
        </div>
      </div>
    </>
  );
}

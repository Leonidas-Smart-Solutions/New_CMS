import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { FOLLOWUP_STATUSES, FOLLOWUP_TYPES, MARKETS, marketOf } from "@/lib/constants";
import { formatDateTime } from "@/lib/dates";
import { countFollowUps, listFollowUps } from "@/services/followup.service";
import { userOptions } from "@/services/user.service";
import { Card, PageHeader } from "@/components/ui/Card";
import { Person } from "@/components/ui/Avatar";
import { Badge, OptionBadge } from "@/components/ui/Badge";
import { DataTable, Pagination } from "@/components/ui/DataTable";
import { ActionButton } from "@/components/forms/ActionButton";
import { FilterBar, Tabs, type FilterConfig } from "@/components/forms/FilterBar";
import { followUpFields, marketFilter, optionsOf } from "@/components/forms/definitions";
import { FollowUpActions } from "@/components/crm/RowActions";

export const metadata = { title: "Follow-ups" };

export default async function FollowUpsPage({ searchParams }: PageProps<"/follow-ups">) {
  const user = await requireUser("followups.view");
  const params = await searchParams;
  const isManager = user.scope !== "own";
  const [result, counts, people] = await Promise.all([
    listFollowUps(user, params),
    countFollowUps(user),
    isManager ? userOptions(user, "followups.receive") : Promise.resolve([]),
  ]);
  const now = Date.now();

  const filters: FilterConfig[] = [
    ...marketFilter(user.markets),
    { name: "type", label: "Type", type: "select", options: optionsOf(FOLLOWUP_TYPES) },
    ...(isManager ? [{ name: "assignee", label: "Employee", type: "select" as const, options: people }] : []),
    ...(params.view === "all"
      ? [
          { name: "status", label: "Status", type: "select" as const, options: optionsOf(FOLLOWUP_STATUSES) },
          { name: "from", label: "Due from", type: "date" as const },
          { name: "to", label: "to", type: "date" as const },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        title="Follow-ups"
        icon="followups"
        subtitle={counts.overdue ? <Badge tone="red">{counts.overdue} overdue</Badge> : "Nothing overdue — nice work."}
        actions={<ActionButton label="+ Schedule follow-up" fields={followUpFields(isManager ? people : undefined, true)} action={{ url: "/api/followups" }} />}
      />
      <Card padded={false}>
        <Tabs
          name="view"
          tabs={[
            { value: "today", label: "Today", count: counts.today },
            { value: "overdue", label: "Overdue", count: counts.overdue },
            { value: "upcoming", label: "Upcoming" },
            { value: "completed", label: "Completed" },
            { value: "all", label: "All" },
          ]}
        />
        <FilterBar filters={filters} />
        <DataTable
          rows={result.data}
          empty="No follow-ups here."
          columns={[
            {
              header: "Due",
              cell: (f) => (
                <span className={["pending", "missed"].includes(f.status) && new Date(f.dueAt).getTime() < now ? "font-medium text-red-600" : ""}>
                  {formatDateTime(f.dueAt)}
                </span>
              ),
            },
            {
              header: "Lead",
              cell: (f) => (
                <div>
                  <Link className="link" href={`/leads/${f.lead?._id}`}>{f.lead?.companyName}</Link>
                  <p className="text-xs text-slate-500">
                    {f.lead?.contactPerson} · <a href={`tel:+${f.lead?.phone}`} className="hover:underline">+{f.lead?.phone}</a>
                  </p>
                  {user.markets.length > 1 && <span className="mt-0.5 inline-block"><OptionBadge of={MARKETS} value={marketOf(f.market)} /></span>}
                </div>
              ),
            },
            { header: "Type", cell: (f) => FOLLOWUP_TYPES.label(f.type) },
            { header: "Notes", cell: (f) => <span className="text-slate-600">{f.outcome ? `Outcome: ${f.outcome}` : f.notes}</span> },
            { header: "Assigned", cell: (f) => <Person name={f.assignedTo?.name} /> },
            { header: "Status", cell: (f) => <span className="flex gap-1"><OptionBadge of={FOLLOWUP_STATUSES} value={f.status} />{f.completedLate && <Badge tone="amber">Late</Badge>}</span> },
            { header: "", cell: (f) => <FollowUpActions followUp={f} /> },
          ]}
        />
        <Pagination total={result.total} page={result.page} limit={result.limit} params={params} basePath="/follow-ups" />
      </Card>
    </>
  );
}

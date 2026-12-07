import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { CALL_OUTCOMES, LEAD_STATUSES, MARKETS, isConnected, marketOf } from "@/lib/constants";
import { formatDate, formatDateTime } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { param, withParams, type SearchParams } from "@/lib/query";
import { listLeads } from "@/services/lead.service";
import { getSettingLists } from "@/services/settings.service";
import { userOptions } from "@/services/user.service";
import { Card, PageHeader } from "@/components/ui/Card";
import { Person } from "@/components/ui/Avatar";
import { ButtonLink } from "@/components/ui/Button";
import { Badge, OptionBadge } from "@/components/ui/Badge";
import { DataTable, Pagination } from "@/components/ui/DataTable";
import { FilterBar, Tabs, type FilterConfig } from "@/components/forms/FilterBar";
import { marketFilter, optionsOf, toOptions } from "@/components/forms/definitions";

export const metadata = { title: "Leads" };

/** Quick tabs → the list filters they stand for. */
const VIEWS: Record<string, SearchParams> = {
  open: { open: "1" },
  unassigned: { assignee: "unassigned", open: "1" },
  mine: { assignee: "me" },
  today: { followUp: "today" },
  not_connected: { call: "not_connected", open: "1" },
  converted: { status: "converted" },
  lost: { status: "lost" },
  deleted: { deleted: "1" },
};

export default async function LeadsPage({ searchParams }: PageProps<"/leads">) {
  const user = await requireUser("leads.view");
  const params = await searchParams;
  const view = param(params, "view") ?? "";
  const query = { ...VIEWS[view], ...params };

  const [result, lists, people] = await Promise.all([
    listLeads(user, query),
    getSettingLists(),
    user.scope !== "own" ? userOptions(user, "leads.receive") : Promise.resolve([]),
  ]);

  const filters: FilterConfig[] = [
    { name: "q", label: "Search company, contact, phone, email…", type: "search" },
    ...marketFilter(user.markets),
    { name: "status", label: "Status", type: "select", options: optionsOf(LEAD_STATUSES) },
    { name: "call", label: "Last call", type: "select", options: [{ value: "not_connected", label: "Not connected" }, { value: "connected", label: "Connected" }, { value: "never", label: "Never called" }] },
    ...(people.length ? [{ name: "assignee", label: "Assigned to", type: "select" as const, options: [{ value: "unassigned", label: "Unassigned" }, ...people] }] : []),
    { name: "source", label: "Source", type: "select", options: toOptions(lists.lead_sources) },
    { name: "industry", label: "Industry", type: "select", options: toOptions(lists.industries) },
    { name: "from", label: "Created from", type: "date" },
    { name: "to", label: "to", type: "date" },
  ];

  const tabs = [
    { value: "", label: "All" },
    { value: "open", label: "Open" },
    ...(can(user, "leads.assign") ? [{ value: "unassigned", label: "Unassigned" }] : []),
    { value: "mine", label: "My leads" },
    { value: "today", label: "Follow-up today" },
    { value: "not_connected", label: "Not connected" },
    { value: "converted", label: "Converted" },
    { value: "lost", label: "Lost" },
    ...(can(user, "leads.delete") ? [{ value: "deleted", label: "Deleted" }] : []),
  ];

  return (
    <>
      <PageHeader
        title="Leads"
        icon="leads"
        subtitle={`${result.total} lead${result.total === 1 ? "" : "s"}`}
        actions={
          <>
            {can(user, "leads.bulkEmail") && view !== "deleted" && (
              <ButtonLink variant="secondary" href={withParams("/leads/email", query, { page: null, view: null })} title="Email the leads matching these filters">
                Bulk email
              </ButtonLink>
            )}
            {can(user, "leads.import") && <ButtonLink variant="secondary" href="/leads/import">Import</ButtonLink>}
            {can(user, "leads.create") && <ButtonLink href="/leads/new">+ Add lead</ButtonLink>}
          </>
        }
      />
      <Card padded={false}>
        <Tabs name="view" tabs={tabs} />
        <FilterBar filters={filters} />
        <DataTable
          rows={result.data}
          empty="No leads match these filters."
          columns={[
            {
              header: "Company",
              cell: (l) => (
                <div>
                  <Link className="link" href={`/leads/${l._id}`}>{l.companyName}</Link>
                  <p className="text-xs text-slate-500">{l.leadCode} · {l.contactPerson}</p>
                  {user.markets.length > 1 && <span className="mt-0.5 inline-block"><OptionBadge of={MARKETS} value={marketOf(l.market)} /></span>}
                </div>
              ),
            },
            { header: "Phone", cell: (l) => <a href={`tel:+${l.phone}`} className="text-slate-700">+{l.phone}</a> },
            { header: "Status", cell: (l) => <OptionBadge of={LEAD_STATUSES} value={l.status} /> },
            { header: "Assigned to", cell: (l) => <Person name={l.assignedTo?.name} /> },
            {
              header: "Last call",
              cell: (l) =>
                l.lastCallOutcome ? (
                  <div className="space-y-0.5">
                    {isConnected(l.lastCallOutcome) ? <Badge tone="green">Connected</Badge> : <Badge tone="amber">Not connected{(l.notConnectedCount ?? 0) > 1 ? ` ×${l.notConnectedCount}` : ""}</Badge>}
                    <p className="text-xs text-slate-500" title={CALL_OUTCOMES.label(l.lastCallOutcome)}>{formatDateTime(l.lastCallAt)}</p>
                  </div>
                ) : (
                  <span className="text-xs text-slate-400">Not called</span>
                ),
            },
            { header: "Source", cell: (l) => l.source },
            { header: "Next follow-up", cell: (l) => (l.nextFollowUpAt ? formatDateTime(l.nextFollowUpAt) : "—") },
            { header: "Created", cell: (l) => formatDate(l.createdAt) },
          ]}
        />
        <Pagination total={result.total} page={result.page} limit={result.limit} params={params} basePath="/leads" />
      </Card>
    </>
  );
}

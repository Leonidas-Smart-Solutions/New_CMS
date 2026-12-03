import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { CLIENT_STATUSES, MARKETS, marketOf } from "@/lib/constants";
import { formatCurrency, formatDate } from "@/lib/dates";
import { listClients } from "@/services/client.service";
import { getSettingLists } from "@/services/settings.service";
import { userOptions } from "@/services/user.service";
import { Card, PageHeader } from "@/components/ui/Card";
import { Person } from "@/components/ui/Avatar";
import { OptionBadge } from "@/components/ui/Badge";
import { DataTable, Pagination } from "@/components/ui/DataTable";
import { FilterBar, type FilterConfig } from "@/components/forms/FilterBar";
import { marketFilter, optionsOf, toOptions } from "@/components/forms/definitions";

export const metadata = { title: "Clients" };

export default async function ClientsPage({ searchParams }: PageProps<"/clients">) {
  const user = await requireUser("clients.view");
  const params = await searchParams;
  const isManager = user.scope !== "own";
  const [result, lists, managers] = await Promise.all([
    listClients(user, params),
    getSettingLists(),
    isManager ? userOptions(user, "clients.own") : Promise.resolve([]),
  ]);

  const filters: FilterConfig[] = [
    { name: "q", label: "Search company, contact, phone…", type: "search" },
    ...marketFilter(user.markets),
    { name: "status", label: "Status", type: "select", options: optionsOf(CLIENT_STATUSES) },
    { name: "service", label: "Service", type: "select", options: toOptions(lists.services) },
    { name: "industry", label: "Industry", type: "select", options: toOptions(lists.industries) },
    ...(isManager ? [{ name: "accountManager", label: "Account manager", type: "select" as const, options: managers }] : []),
  ];

  return (
    <>
      <PageHeader icon="clients" title="Clients" subtitle={`${result.total} client${result.total === 1 ? "" : "s"} · converted leads appear here automatically`} />
      <Card padded={false}>
        <FilterBar filters={filters} />
        <DataTable
          rows={result.data}
          empty="No clients yet. Convert a lead to add one."
          columns={[
            { header: "Company", cell: (c) => <div><Link className="link" href={`/clients/${c._id}`}>{c.companyName}</Link><p className="text-xs text-slate-500">{c.clientCode} · {c.contactPerson}</p>{user.markets.length > 1 && <span className="mt-0.5 inline-block"><OptionBadge of={MARKETS} value={marketOf(c.market)} /></span>}</div> },
            { header: "Services", cell: (c) => c.services.join(", ") },
            { header: "Agreement start", cell: (c) => formatDate(c.agreementStartDate) },
            { header: "Contract value", cell: (c) => formatCurrency(c.contractValue) },
            { header: "Account manager", cell: (c) => <Person name={c.accountManager?.name} /> },
            { header: "Status", cell: (c) => <OptionBadge of={CLIENT_STATUSES} value={c.status} /> },
          ]}
        />
        <Pagination total={result.total} page={result.page} limit={result.limit} params={params} basePath="/clients" />
      </Card>
    </>
  );
}

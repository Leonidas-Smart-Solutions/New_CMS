import { requireUser } from "@/lib/auth";
import { AUDIT_ACTIONS } from "@/lib/constants";
import { formatDateTime } from "@/lib/dates";
import { listAuditLogs } from "@/services/audit.service";
import { Card, PageHeader } from "@/components/ui/Card";
import { OptionBadge } from "@/components/ui/Badge";
import { DataTable, Pagination } from "@/components/ui/DataTable";
import { FilterBar } from "@/components/forms/FilterBar";
import { optionsOf } from "@/components/forms/definitions";

export const metadata = { title: "Audit log" };

const ENTITIES = ["lead", "client", "user", "team", "role", "setting", "report"].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }));

function describe(changes?: Record<string, unknown>) {
  if (!changes) return "";
  return Object.entries(changes)
    .map(([field, c]) => {
      const change = c as { from?: unknown; to?: unknown };
      return change && typeof change === "object" && "to" in change
        ? `${field}: ${JSON.stringify(change.from ?? "—")} → ${JSON.stringify(change.to ?? "—")}`
        : `${field}: ${JSON.stringify(c)}`;
    })
    .join(" · ");
}

export default async function AuditPage({ searchParams }: PageProps<"/settings/audit">) {
  await requireUser("audit.view");
  const params = await searchParams;
  const result = await listAuditLogs(params);
  return (
    <>
      <PageHeader icon="shield" title="Audit log" subtitle="Every create, update, delete, login, import and export. Read-only." />
      <Card padded={false}>
        <FilterBar
          filters={[
            { name: "q", label: "Record code, e.g. LD-000123", type: "search" },
            { name: "action", label: "Action", type: "select", options: optionsOf(AUDIT_ACTIONS) },
            { name: "entity", label: "Record type", type: "select", options: ENTITIES },
            { name: "from", label: "From", type: "date" },
            { name: "to", label: "to", type: "date" },
          ]}
        />
        <DataTable
          rows={result.data}
          empty="No entries for this period."
          columns={[
            { header: "When", cell: (r) => formatDateTime(r.createdAt) },
            { header: "User", cell: (r) => r.user?.name ?? "System" },
            { header: "Action", cell: (r) => <OptionBadge of={AUDIT_ACTIONS} value={r.action} /> },
            { header: "Record", cell: (r) => `${r.entity}${r.entityCode ? ` ${r.entityCode}` : ""}` },
            { header: "Changes", cell: (r) => <span className="break-all text-xs text-slate-600">{describe(r.changes)}</span> },
          ]}
        />
        <Pagination total={result.total} page={result.page} limit={result.limit} params={params} basePath="/settings/audit" />
      </Card>
    </>
  );
}

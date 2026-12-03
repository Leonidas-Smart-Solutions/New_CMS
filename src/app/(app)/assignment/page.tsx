import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { LEAD_STATUSES, marketOf } from "@/lib/constants";
import { startOfMonth } from "@/lib/dates";
import { allocation } from "@/services/assignment.service";
import { listLeads } from "@/services/lead.service";
import { userOptions } from "@/services/user.service";
import { Card, PageHeader } from "@/components/ui/Card";
import { DataTable, Pagination } from "@/components/ui/DataTable";
import { param } from "@/lib/query";
import { BulkAssign } from "./BulkAssign";

export const metadata = { title: "Lead Assignment" };

const OPEN_STATUSES = LEAD_STATUSES.list.filter((s) => !["new", "converted", "lost"].includes(s.value));

export default async function AssignmentPage({ searchParams }: PageProps<"/assignment">) {
  const user = await requireUser("leads.assign");
  const params = await searchParams;
  const [rows, unassigned, people] = await Promise.all([
    allocation(user, startOfMonth()),
    listLeads(user, { assignee: "unassigned", open: "1", sort: "createdAt", limit: "100", page: param(params, "page") }),
    userOptions(user, "leads.receive"),
  ]);

  return (
    <div className="space-y-5">
      <PageHeader icon="assignment" title="Lead Assignment" subtitle="Balance work across your BDRs. Click a number to see those leads." />

      <Card title="Employee-wise allocation (open leads)" padded={false}>
        <DataTable
          rows={rows.map((r) => ({ ...r, _id: r.userId }))}
          empty="No active BDRs yet. Add them under Employee Management."
          columns={[
            { header: "BDR", cell: (r) => <Link className="link" href={`/leads?assignee=${r.userId}&view=open`}>{r.name}</Link> },
            ...OPEN_STATUSES.map((s) => ({
              header: s.label,
              cell: (r: (typeof rows)[number]) => (r.counts[s.value] ? <Link className="link" href={`/leads?assignee=${r.userId}&status=${s.value}`}>{r.counts[s.value]}</Link> : <span className="text-slate-300">0</span>),
            })),
            { header: "Total open", cell: (r) => <strong>{r.open}</strong> },
            { header: "Converted (month)", cell: (r) => r.convertedThisMonth },
          ]}
        />
      </Card>

      <Card title={`Unassigned leads (${unassigned.total})`} padded={false}>
        <BulkAssign
          leads={unassigned.data.map((l) => ({ _id: l._id, leadCode: l.leadCode, companyName: l.companyName, contactPerson: l.contactPerson, source: l.source, createdAt: l.createdAt, market: marketOf(l.market) }))}
          people={people}
        />
        <Pagination total={unassigned.total} page={unassigned.page} limit={unassigned.limit} params={params} basePath="/assignment" />
      </Card>
    </div>
  );
}

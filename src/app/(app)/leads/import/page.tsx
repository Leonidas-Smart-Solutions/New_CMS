import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { importHistory } from "@/services/import.service";
import { Card, PageHeader } from "@/components/ui/Card";
import { ImportWizard } from "./ImportWizard";

export const metadata = { title: "Import leads" };

export default async function ImportPage() {
  const user = await requireUser("leads.import");
  const history = (await importHistory(user)) as unknown as {
    _id: string;
    fileName: string;
    createdAt: string;
    inserted: number;
    duplicates: number;
    failed: number;
    uploadedBy?: { name: string };
  }[];
  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader icon="import" title="Import leads" subtitle="Bulk-add leads from Excel or CSV" />
      <Card>
        <ImportWizard markets={user.markets} />
      </Card>
      {history.length > 0 && (
        <Card title="Import history" padded={false}>
          <ul className="divide-y divide-slate-100 text-sm">
            {history.map((h) => (
              <li key={h._id} className="flex flex-wrap justify-between gap-2 px-4 py-2.5">
                <span>{h.fileName} <span className="text-xs text-slate-500">· {h.uploadedBy?.name} · {formatDateTime(h.createdAt)}</span></span>
                <span className="text-xs text-slate-600">{h.inserted} imported · {h.duplicates} duplicates · {h.failed} failed</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

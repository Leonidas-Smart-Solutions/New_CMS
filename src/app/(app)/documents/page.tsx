import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { listCompanyDocuments } from "@/services/company-document.service";
import { listDocuments } from "@/services/employee-document.service";
import { Card, PageHeader } from "@/components/ui/Card";
import { DocumentTable } from "@/components/crm/EmployeeDocuments";
import { CompanyDocuments, UploadCompanyDocument } from "./CompanyDocuments";

export const metadata = { title: "Documents" };

/** Company documents HR shares with everyone (policies, handbook, forms…) and the employee's own documents. */
export default async function DocumentsPage() {
  const user = await requireUser();
  const canManage = can(user, "companyDocs.manage");
  const [company, mine] = await Promise.all([listCompanyDocuments(user), listDocuments(user, user.id)]);

  return (
    <div className="space-y-6">
      <PageHeader
        icon="file"
        title="Documents"
        subtitle="Company policies, the handbook, holiday lists, forms and your own documents"
        actions={canManage ? <UploadCompanyDocument markets={user.markets} /> : undefined}
      />
      <Card title="Company documents" icon="file" padded={false}>
        <CompanyDocuments docs={company} canManage={canManage} />
      </Card>
      <Card title="My documents" icon="inbox" padded={false}>
        {mine.length ? (
          <DocumentTable docs={mine} base={`/api/users/${user.id}/documents`} />
        ) : (
          <p className="px-5 py-8 text-center text-sm text-slate-500">No documents yet. HR adds your ID proofs, letters and other documents here.</p>
        )}
      </Card>
    </div>
  );
}

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { listDocuments } from "@/services/employee-document.service";
import { Card, PageHeader } from "@/components/ui/Card";
import { Form } from "@/components/forms/Form";
import { DocumentTable } from "@/components/crm/EmployeeDocuments";

export const metadata = { title: "My profile" };

export default async function ProfilePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const documents = await listDocuments(user, user.id);
  return (
    <div className="space-y-6">
      <div className="max-w-md">
        <PageHeader icon="shield" title="Change password" subtitle={`${user.name} · ${user.email}`} />
        {user.mustChangePassword && (
          <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Please set a new password before continuing.</p>
        )}
        <Card>
          <Form
            fields={[
              { name: "currentPassword", label: "Current password", type: "password", required: true },
              { name: "newPassword", label: "New password", type: "password", required: true, strongPassword: true, help: "At least 8 characters, with a letter and a number" },
              { name: "confirmPassword", label: "Confirm new password", type: "password", required: true, sameAs: { field: "newPassword", message: "Passwords don't match" } },
            ]}
            action={{ url: "/api/auth/password", submitLabel: "Update password", redirect: "/" }}
          />
        </Card>
      </div>
      {!user.mustChangePassword && (
        <Card title="My documents" icon="inbox" className="max-w-4xl" padded={false}>
          {documents.length ? (
            <DocumentTable docs={documents} base={`/api/users/${user.id}/documents`} />
          ) : (
            <p className="px-5 py-8 text-center text-sm text-slate-500">No documents yet. HR adds your ID proofs, letters and other documents here.</p>
          )}
        </Card>
      )}
    </div>
  );
}

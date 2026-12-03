import { requireUser } from "@/lib/auth";
import { getLead } from "@/services/lead.service";
import { getSettingLists } from "@/services/settings.service";
import { Card, PageHeader } from "@/components/ui/Card";
import { Form } from "@/components/forms/Form";
import { leadFields } from "@/components/forms/definitions";

export const metadata = { title: "Edit lead" };

export default async function EditLeadPage({ params }: PageProps<"/leads/[id]/edit">) {
  const user = await requireUser("leads.edit");
  const { id } = await params;
  const [lead, lists] = await Promise.all([getLead(user, id), getSettingLists()]);
  return (
    <div className="max-w-3xl">
      <PageHeader title={`Edit ${lead.companyName}`} subtitle={lead.leadCode} />
      <Card>
        <Form
          columns={2}
          fields={leadFields(lists, { ...lead, phone: `+${lead.phone}` }, undefined, user.markets)}
          action={{ url: `/api/leads/${id}`, method: "PATCH", extra: { expectedUpdatedAt: lead.updatedAt }, submitLabel: "Save changes", redirect: `/leads/${id}` }}
        />
      </Card>
    </div>
  );
}

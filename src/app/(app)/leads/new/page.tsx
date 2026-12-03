import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getSettingLists } from "@/services/settings.service";
import { userOptions } from "@/services/user.service";
import { MARKETS } from "@/lib/constants";
import { Card, PageHeader } from "@/components/ui/Card";
import { Form } from "@/components/forms/Form";
import { leadFields } from "@/components/forms/definitions";

export const metadata = { title: "Add lead" };

export default async function NewLeadPage() {
  const user = await requireUser("leads.create");
  const [lists, assignees] = await Promise.all([
    getSettingLists(),
    can(user, "leads.assign") ? userOptions(user, "leads.receive") : Promise.resolve(undefined),
  ]);
  return (
    <div className="max-w-3xl">
      <PageHeader icon="new" title="Add lead" subtitle="The phone number and email are checked for duplicates as you type." />
      <Card>
        <Form
          columns={2}
          fields={leadFields(
            lists,
            undefined,
            assignees?.map((a) => ({ value: a.value, label: `${a.label} · ${a.openLeads} open${a.markets.length === 1 ? ` · ${MARKETS.label(a.markets[0])} only` : ""}` })),
            user.markets,
          )}
          action={{ url: "/api/leads", submitLabel: "Save lead", redirect: "/leads/{id}" }}
        />
      </Card>
    </div>
  );
}

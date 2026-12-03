import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { CLIENT_STATUSES, MARKETS, marketOf } from "@/lib/constants";
import { DAY, formatCurrency, formatDate } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { listActivities } from "@/services/activity.service";
import { getClient } from "@/services/client.service";
import { getSettingLists } from "@/services/settings.service";
import { userOptions, worksIn } from "@/services/user.service";
import { Card, DetailList, PageHeader } from "@/components/ui/Card";
import { Avatar } from "@/components/ui/Avatar";
import { OptionBadge } from "@/components/ui/Badge";
import { ActionButton } from "@/components/forms/ActionButton";
import { Form } from "@/components/forms/Form";
import { clientFields, clientStatusFields, interactionFields } from "@/components/forms/definitions";
import { Timeline } from "@/components/crm/Timeline";

export const metadata = { title: "Client" };

export default async function ClientPage({ params }: PageProps<"/clients/[id]">) {
  const user = await requireUser("clients.view");
  const { id } = await params;
  const client = await getClient(user, id);
  const canReassign = can(user, "clients.reassign");
  const [activities, lists, managers] = await Promise.all([
    client.lead ? listActivities(client.lead._id) : Promise.resolve([]),
    getSettingLists(),
    canReassign ? userOptions(user, "clients.own").then((list) => list.filter(worksIn(client.market))) : Promise.resolve(null),
  ]);
  const daysToConvert = client.lead?.createdAt ? Math.max(0, Math.round((new Date(client.createdAt).getTime() - new Date(client.lead.createdAt).getTime()) / DAY)) : null;
  const url = `/api/clients/${id}`;

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3"><Avatar name={client.companyName} size="md" />{client.companyName} <OptionBadge of={CLIENT_STATUSES} value={client.status} /> <OptionBadge of={MARKETS} value={marketOf(client.market)} /></span>}
        subtitle={<>{client.clientCode} · {client.contactPerson} · Account manager: {client.accountManager?.name}</>}
        actions={
          can(user, "clients.edit") && (
            <>
              <ActionButton variant="secondary" label="Change status" fields={clientStatusFields(client.status)} action={{ url, method: "PATCH" }} />
              <ActionButton
                label="Edit"
                title="Edit client"
                columns={2}
                fields={clientFields({ ...client, phone: `+${client.phone}`, accountManagerId: client.accountManager?._id }, lists, managers)}
                action={{ url, method: "PATCH", submitLabel: "Save changes" }}
              />
            </>
          )
        }
      />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="Details">
            <DetailList
              items={[
                { label: "Contact number", value: <a className="link" href={`tel:+${client.phone}`}>+{client.phone}</a> },
                { label: "Email", value: client.email && <a className="link" href={`mailto:${client.email}`}>{client.email}</a> },
                { label: "Industry", value: client.industry },
                { label: "Services", value: client.services.join(", ") },
                { label: "Agreement start", value: formatDate(client.agreementStartDate) },
                { label: "Contract value", value: formatCurrency(client.contractValue) },
                { label: "Address", value: client.address },
                { label: "Remarks", value: client.remarks },
              ]}
            />
          </Card>
          {can(user, "clients.edit") && client.lead && (
            <Card title="Log an interaction">
              <Form fields={interactionFields()} action={{ url: `/api/leads/${client.lead._id}/activities`, submitLabel: "Save to timeline" }} />
            </Card>
          )}
          <Card title="Full history (lead + client)">
            <Timeline items={activities} />
          </Card>
        </div>
        <Card title="Origin">
          <DetailList
            items={[
              { label: "Original lead", value: client.lead && <Link className="link" href={`/leads/${client.lead._id}`}>{client.lead.leadCode}</Link> },
              { label: "Lead source", value: client.lead?.source },
              { label: "Sourced by", value: client.lead?.createdBy?.name },
              { label: "Converted by", value: client.createdBy?.name },
              { label: "Converted on", value: formatDate(client.createdAt) },
              { label: "Days from lead to client", value: daysToConvert != null ? String(daysToConvert) : null },
            ]}
          />
        </Card>
      </div>
    </>
  );
}

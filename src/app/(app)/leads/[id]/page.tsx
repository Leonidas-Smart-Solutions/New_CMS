import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { APPOINTMENT_MODES, APPOINTMENT_STATUSES, CALL_OUTCOMES, CLOSED_LEAD_STATUSES, FOLLOWUP_STATUSES, FOLLOWUP_TYPES, LEAD_STATUSES, MARKETS, isConnected, marketOf } from "@/lib/constants";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { listActivities } from "@/services/activity.service";
import { listAppointments } from "@/services/appointment.service";
import { assignmentHistory } from "@/services/assignment.service";
import { listFollowUps } from "@/services/followup.service";
import { getLead } from "@/services/lead.service";
import { getSettingLists } from "@/services/settings.service";
import { userOptions, worksIn } from "@/services/user.service";
import { Card, DetailList, EmptyState, PageHeader } from "@/components/ui/Card";
import { Avatar } from "@/components/ui/Avatar";
import { Badge, OptionBadge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { ActionButton } from "@/components/forms/ActionButton";
import { Form } from "@/components/forms/Form";
import { AppointmentActions, FollowUpActions } from "@/components/crm/RowActions";
import { Timeline } from "@/components/crm/Timeline";
import { EmailGenerator } from "@/components/crm/EmailGenerator";
import {
  appointmentFields,
  assignFields,
  convertFields,
  followUpFields,
  interactionFields,
  logCallFields,
  lostFields,
  reopenFields,
  statusFields,
} from "@/components/forms/definitions";

export const metadata = { title: "Lead" };

export default async function LeadPage({ params }: PageProps<"/leads/[id]">) {
  const user = await requireUser("leads.view");
  const { id } = await params;
  const lead = await getLead(user, id);
  const managersView = can(user, "leads.assign");

  const [activities, followUps, appointments, history, lists, bdrs, staff] = await Promise.all([
    listActivities(id),
    listFollowUps(user, { view: "all", lead: id, limit: "50" }),
    listAppointments(user, { lead: id, limit: "50", sort: "-scheduledAt" }),
    assignmentHistory(id),
    getSettingLists(),
    userOptions(user, "leads.receive"),
    managersView ? userOptions(user, "clients.own") : Promise.resolve([]),
  ]);
  // Only people who work in this lead's market can be given it, its meetings or its follow-ups.
  const market = marketOf(lead.market);
  const inMarket = { bdrs: bdrs.filter(worksIn(market)), staff: staff.filter(worksIn(market)) };

  const closed = CLOSED_LEAD_STATUSES.includes(lead.status);
  const editable = !lead.isDeleted && !closed;
  const assigneeOptions = inMarket.bdrs.map((b) => ({ value: b.value, label: `${b.label} · ${b.openLeads} open` }));
  const leadUrl = `/api/leads/${id}`;

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3"><Avatar name={lead.companyName} size="md" />{lead.companyName} <OptionBadge of={LEAD_STATUSES} value={lead.status} /> <OptionBadge of={MARKETS} value={market} /> {lead.isDeleted && <Badge tone="red">Deleted</Badge>}</span>}
        subtitle={<>{lead.leadCode} · {lead.contactPerson}{lead.designation ? `, ${lead.designation}` : ""} · Assigned to {lead.assignedTo?.name ?? "nobody yet"}</>}
        actions={
          <>
            {!lead.isDeleted && <EmailGenerator leadId={id} canLog={can(user, "leads.edit")} />}
            {editable && (
              <ActionButton
                label="Log call"
                title={`Log a call to ${lead.contactPerson} (+${lead.phone})`}
                autoOpenKey="call"
                fields={logCallFields()}
                action={{ url: `${leadUrl}/activities`, extra: { type: "call" }, submitLabel: "Save call" }}
              />
            )}
            {editable && (can(user, "leads.editAssigned") || !lead.assignedTo || lead.assignedTo._id === user.id) && <ButtonLink variant="secondary" href={`/leads/${id}/edit`}>Edit</ButtonLink>}
            {editable && <ActionButton variant="secondary" label="Change status" fields={statusFields(lead.status, !can(user, "leads.advance"))} action={{ url: `${leadUrl}/status`, method: "PATCH" }} />}
            {editable && managersView && (
              <ActionButton
                variant="secondary"
                label={lead.assignedTo ? "Reassign" : "Assign"}
                fields={assignFields(assigneeOptions, !!lead.assignedTo)}
                action={{ url: "/api/assignments", extra: { leadIds: [id] }, submitLabel: lead.assignedTo ? "Reassign" : "Assign" }}
              />
            )}
            {editable && can(user, "leads.convert") && (
              <ActionButton
                label="Convert"
                title="Convert to client"
                autoOpenKey="convert"
                columns={2}
                fields={convertFields(lead, lists, managersView ? inMarket.staff : inMarket.bdrs, lead.assignedTo?._id ?? user.id)}
                action={{ url: `${leadUrl}/convert`, submitLabel: "Convert to client", redirect: "/clients/{id}" }}
              />
            )}
            {editable && can(user, "leads.markLost") && (
              <ActionButton variant="danger" label="Mark lost" autoOpenKey="lost" fields={lostFields(lists)} action={{ url: `${leadUrl}/lost`, submitLabel: "Mark as lost" }} />
            )}
            {closed && !lead.isDeleted && can(user, "leads.reopen") && (lead.status === "lost" || can(user, "leads.reopenConverted")) && (
              <ActionButton variant="secondary" label="Reopen" fields={reopenFields(lead.status === "converted")} action={{ url: `${leadUrl}/reopen` }} />
            )}
            {lead.client && <ButtonLink href={`/clients/${lead.client._id}`}>Open client {lead.client.clientCode}</ButtonLink>}
            {can(user, "leads.delete") &&
              (lead.isDeleted ? (
                <ActionButton variant="secondary" label="Restore" confirmText="Restore this lead?" action={{ url: `${leadUrl}/restore` }} />
              ) : (
                <ActionButton variant="ghost" label="Delete" confirmText="Delete this lead? Its open follow-ups and appointments will be cancelled. You can restore it later." action={{ url: leadUrl, method: "DELETE", redirect: "/leads", submitLabel: "Delete" }} />
              ))}
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="Details">
            <DetailList
              items={[
                { label: "Contact number", value: <a className="link" href={`tel:+${lead.phone}`}>+{lead.phone}</a> },
                { label: "Market", value: MARKETS.label(market) },
                {
                  label: "Calls",
                  value: lead.callAttempts ? (
                    <span className="flex flex-wrap items-center gap-2">
                      {lead.callAttempts} logged · last {formatDateTime(lead.lastCallAt)}
                      <OptionBadge of={CALL_OUTCOMES} value={lead.lastCallOutcome} />
                      {!isConnected(lead.lastCallOutcome) && (lead.notConnectedCount ?? 0) > 1 && <Badge tone="amber">Not connected {lead.notConnectedCount}× in a row</Badge>}
                    </span>
                  ) : "No calls logged yet",
                },
                { label: "Email", value: lead.email && <a className="link" href={`mailto:${lead.email}`}>{lead.email}</a> },
                { label: "Industry", value: lead.industry },
                { label: "Website", value: lead.website && <a className="link" href={lead.website} target="_blank" rel="noreferrer">{lead.website}</a> },
                { label: "Location", value: lead.location },
                { label: "Lead source", value: lead.source },
                { label: "Deal value", value: lead.dealValue != null ? formatCurrency(lead.dealValue) : null },
                { label: "Created", value: `${formatDateTime(lead.createdAt)} by ${lead.createdBy?.name ?? "—"}` },
                ...(lead.status === "lost" ? [{ label: "Lost reason", value: `${lead.lostReason ?? ""}${lead.lostNote ? ` — ${lead.lostNote}` : ""}` }] : []),
                ...(lead.convertedAt ? [{ label: "Converted", value: formatDate(lead.convertedAt) }] : []),
                { label: "Remarks", value: lead.remarks },
              ]}
            />
          </Card>

          {editable && (
            <Card title="Log an interaction">
              <Form fields={interactionFields()} action={{ url: `${leadUrl}/activities`, submitLabel: "Save to timeline" }} />
            </Card>
          )}

          <Card title={`Timeline (${activities.length})`}>
            <Timeline items={activities} />
          </Card>
        </div>

        <div className="space-y-5">
          <Card
            title="Follow-ups"
            padded={false}
            actions={editable && (
              <ActionButton size="sm" label="+ Schedule" title="Schedule follow-up" autoOpenKey="followup" fields={followUpFields(managersView ? inMarket.staff : undefined)} action={{ url: "/api/followups", extra: { lead: id } }} />
            )}
          >
            {followUps.data.length ? (
              <ul className="divide-y divide-slate-100">
                {followUps.data.map((f) => (
                  <li key={f._id} className="space-y-1.5 px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{FOLLOWUP_TYPES.label(f.type)} · {formatDateTime(f.dueAt)}</span>
                      <OptionBadge of={FOLLOWUP_STATUSES} value={f.status} />
                    </div>
                    <p className="text-xs text-slate-500">{f.assignedTo?.name}{f.notes ? ` · ${f.notes}` : ""}{f.outcome ? ` · Outcome: ${f.outcome}` : ""}</p>
                    <FollowUpActions followUp={f} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState>No follow-ups.</EmptyState>
            )}
          </Card>

          <Card
            title="Appointments"
            padded={false}
            actions={editable && (
              <ActionButton size="sm" label="+ Book" title="Book appointment" autoOpenKey="appointment" columns={2} fields={appointmentFields(assigneeOptions, { bdr: lead.assignedTo?._id })} action={{ url: "/api/appointments", extra: { lead: id }, submitLabel: "Book appointment" }} />
            )}
          >
            {appointments.data.length ? (
              <ul className="divide-y divide-slate-100">
                {appointments.data.map((a) => (
                  <li key={a._id} className="space-y-1.5 px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{formatDateTime(a.scheduledAt)}</span>
                      <OptionBadge of={APPOINTMENT_STATUSES} value={a.status} />
                    </div>
                    <p className="text-xs text-slate-500">
                      {a.appointmentCode} · {APPOINTMENT_MODES.label(a.mode)} · {a.assignedBdr?.name}
                      {a.mode === "online" && a.meetingLink && <> · <a className="link" href={a.meetingLink} target="_blank" rel="noreferrer">Join link</a></>}
                      {a.mode === "offline" && a.location && <> · {a.location}</>}
                    </p>
                    {a.remarks && <p className="text-xs text-slate-600">{a.remarks}</p>}
                    <AppointmentActions appointment={a} user={user} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState>No appointments.</EmptyState>
            )}
          </Card>

          <Card title="Assignment history" padded={false}>
            {history.length ? (
              <ul className="divide-y divide-slate-100">
                {history.map((h) => (
                  <li key={h._id} className="px-4 py-2.5 text-sm">
                    <p>{h.fromUser ? `${h.fromUser.name} → ` : ""}<strong className="font-medium">{h.toUser?.name}</strong></p>
                    <p className="text-xs text-slate-500">{formatDateTime(h.assignedAt)} by {h.assignedBy?.name}{h.reason ? ` · ${h.reason}` : ""}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState>Not assigned yet.</EmptyState>
            )}
          </Card>
          <p className="text-center text-xs text-slate-400"><Link href="/leads" className="hover:underline">← Back to leads</Link></p>
        </div>
      </div>
    </>
  );
}

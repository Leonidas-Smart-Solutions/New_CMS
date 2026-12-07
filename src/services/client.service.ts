import "server-only";
import { z } from "zod";
import type { SessionUser } from "@/lib/auth";
import { ACTIVE_APPOINTMENT_STATUSES, CLIENT_STATUSES, CLOSED_LEAD_STATUSES, MARKETS, marketOf, type Market } from "@/lib/constants";
import { badRequest, forbidden, notFound } from "@/lib/errors";
import { withTransaction } from "@/lib/db";
import { can } from "@/lib/permissions";
import { listOptions, param, textSearch, type Paginated, type SearchParams } from "@/lib/query";
import { serialize, type Plain } from "@/lib/serialize";
import {
  dateTime,
  nameField,
  objectId,
  optionalDate,
  optionalEmail,
  optionalNumber,
  optionalText,
  parse,
  normalizePhone,
  phoneInput,
  requiredText,
} from "@/lib/validation";
import { Appointment, Client, FollowUp, Lead, Team, User, nextCode, type ClientDoc } from "@/models";
import { logActivity } from "./activity.service";
import { audit, diff } from "./audit.service";
import { notify } from "./notification.service";
import { findLead, logStatusChange } from "./lead-access";
import { assertInList, getSettingList } from "./settings.service";
import { assignableUserFilter, scopeFor } from "./scope";

type UserRef = { _id: string; name: string } | null;
export type ClientRow = Omit<Plain<ClientDoc>, "accountManager" | "createdBy" | "lead"> & {
  accountManager?: UserRef;
  createdBy?: UserRef;
  lead?: { _id: string; leadCode: string; createdBy?: string; createdAt?: string; source?: string } | null;
};

export async function listClients(user: SessionUser, params: SearchParams): Promise<Paginated<ClientRow>> {
  const filter: Record<string, unknown> = {
    $and: [await scopeFor(user, "client", param(params, "market")), textSearch(param(params, "q"), ["companyName", "contactPerson", "email", "clientCode"], "phone")],
  };
  for (const key of ["status", "industry", "accountManager"] as const) {
    const value = param(params, key);
    if (value) filter[key] = value === "me" ? user._id : value;
  }
  const service = param(params, "service");
  if (service) filter.services = service;

  const { page, limit, sort } = listOptions(params, "-createdAt", ["createdAt", "updatedAt", "companyName", "agreementStartDate", "contractValue"]);
  const [rows, total] = await Promise.all([
    Client.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).populate("accountManager", "name").lean(),
    Client.countDocuments(filter),
  ]);
  return { data: serialize(rows) as unknown as ClientRow[], total, page, limit };
}

export async function getClient(user: SessionUser, id: string) {
  const client = await Client.findOne({ _id: id, ...(await scopeFor(user, "client")) })
    .populate("accountManager createdBy", "name")
    .populate({ path: "lead", select: "leadCode createdBy createdAt source", populate: { path: "createdBy", select: "name" } })
    .lean();
  if (!client) throw notFound("Client");
  return serialize(client) as unknown as ClientRow & { lead: { createdBy?: UserRef } };
}

const clientFields = {
  companyName: requiredText("Company name"),
  contactPerson: nameField("Contact person", 200),
  email: optionalEmail,
  phone: phoneInput,
  industry: optionalText(100),
  address: optionalText(500),
  services: z.array(z.string().trim().min(1)).min(1, "Choose at least one service"),
  agreementStartDate: dateTime("Agreement start date"),
  contractValue: optionalNumber,
  accountManager: objectId("Account manager"),
  remarks: optionalText(2000),
};
const convertSchema = z.object(clientFields);

async function assertServices(services?: string[]) {
  if (!services) return;
  const allowed = await getSettingList("services");
  const unknown = services.filter((s) => !allowed.includes(s));
  if (unknown.length) throw badRequest(`Unknown service: ${unknown.join(", ")}`, { services: "Not in the list" });
}

async function assertAccountManager(user: SessionUser, id: string, market: Market) {
  const ok = await User.exists({ _id: id, ...(await assignableUserFilter(user, market)) });
  if (!ok) throw badRequest(`Choose an active employee from your team who works on ${MARKETS.label(market)} business`, { accountManager: "Not available" });
}

/** Application Flows §H1 — all-or-nothing conversion of a lead into a client. */
export async function convertLead(user: SessionUser, leadId: string, body: unknown) {
  const input = parse(convertSchema, body);
  const lead = await findLead(user, leadId);
  input.phone = normalizePhone(input.phone, marketOf(lead.market));
  if (CLOSED_LEAD_STATUSES.includes(lead.status)) throw badRequest("This lead is already closed");
  await assertServices(input.services);
  await assertInList("industries", input.industry, "industry");
  await assertAccountManager(user, input.accountManager, marketOf(lead.market));

  const now = new Date();
  const client = await withTransaction(async (session) => {
    const [created] = await Client.create(
      [{ ...input, clientCode: await nextCode("client", "CL", session), lead: lead._id, market: marketOf(lead.market), status: "active", createdBy: user._id }],
      { session },
    );
    await Lead.updateOne(
      { _id: lead._id },
      { status: "converted", convertedAt: now, client: created._id, nextFollowUpAt: null, dealValue: lead.dealValue ?? input.contractValue },
      { session },
    );
    await FollowUp.updateMany({ lead: lead._id, status: { $in: ["pending", "missed"] } }, { status: "cancelled", outcome: "Lead converted" }, { session });
    await Appointment.updateMany({ lead: lead._id, status: { $in: ACTIVE_APPOINTMENT_STATUSES } }, { status: "cancelled", remarks: "Lead converted" }, { session });
    return created;
  });

  const from = lead.status;
  lead.status = "converted";
  lead.client = client._id;
  await logStatusChange(user, lead, from, `Converted to client ${client.clientCode}`);
  await audit({ user: user._id, action: "create", entity: "client", entityId: client._id, entityCode: client.clientCode });

  const managerIds = await Team.find({ _id: { $in: await User.find({ _id: { $in: [lead.assignedTo, user._id] } }).distinct("team") } }).distinct("manager");
  await notify([...managerIds, input.accountManager].filter((id) => String(id) !== user.id), {
    type: "lead_converted",
    title: `Converted: ${client.companyName}`,
    message: `${lead.leadCode} became client ${client.clientCode} — by ${user.name}`,
    link: `/clients/${client._id}`,
  });
  return { _id: String(client._id), clientCode: client.clientCode };
}

const updateSchema = z
  .object({
    ...clientFields,
    agreementStartDate: optionalDate,
    status: z.enum(CLIENT_STATUSES.values),
    statusReason: optionalText(500),
  })
  .partial();

/** Application Flows §H2–H4: edit details, change status, change account manager. */
export async function updateClient(user: SessionUser, id: string, body: unknown) {
  const { statusReason, ...input } = parse(updateSchema, body);
  const client = await Client.findOne({ _id: id, ...(await scopeFor(user, "client")) });
  if (!client) throw notFound("Client");
  if (input.phone) input.phone = normalizePhone(input.phone, marketOf(client.market));

  await assertServices(input.services);
  if (input.industry) await assertInList("industries", input.industry, "industry");
  const managerChanged = input.accountManager && input.accountManager !== String(client.accountManager);
  if (managerChanged) {
    if (!can(user, "clients.reassign")) throw forbidden("Only a Manager or Admin can change the account manager");
    await assertAccountManager(user, input.accountManager!, marketOf(client.market));
  }
  if (input.status && input.status !== client.status && input.status !== "active" && !statusReason) {
    throw badRequest("Give a reason for this status", { statusReason: "Required" });
  }

  const previousManager = client.accountManager;
  const changes = diff(client.toObject() as Record<string, unknown>, input as Record<string, unknown>);
  if (!Object.keys(changes).length) return;
  client.set(input);
  await client.save();

  const statusChange = changes.status ? `Status changed to ${CLIENT_STATUSES.label(client.status)}${statusReason ? `: ${statusReason}` : ""}. ` : "";
  await logActivity({
    lead: client.lead,
    client: client._id,
    type: changes.status ? "status_change" : "note",
    user: user._id,
    description: `${statusChange}Updated ${Object.keys(changes).join(", ")}`,
  });
  await audit({ user: user._id, action: "update", entity: "client", entityId: client._id, entityCode: client.clientCode, changes });
  if (managerChanged) {
    await notify([client.accountManager, previousManager], {
      type: "client_assigned",
      title: `Account manager changed: ${client.companyName}`,
      message: `${client.clientCode} is now managed by the new account manager (changed by ${user.name})`,
      link: `/clients/${client._id}`,
    });
  }
}

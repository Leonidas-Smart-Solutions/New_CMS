import "server-only";
import type { SessionUser } from "@/lib/auth";
import { IMPORT_MAX_BYTES, IMPORT_MAX_ROWS, MARKETS, marketsOf, type Market } from "@/lib/constants";
import { badRequest } from "@/lib/errors";
import { readSpreadsheet, toXlsx, type Column } from "@/lib/excel";
import { serialize } from "@/lib/serialize";
import { normalizePhone } from "@/lib/validation";
import { ImportJob, Lead, User, reserveCodes } from "@/models";
import { logActivity } from "./activity.service";
import { audit } from "./audit.service";
import { assignLeads } from "./assignment.service";
import { leadSchema } from "./lead.service";
import { getSettingLists } from "./settings.service";
import { assignableUserFilter, workersIn } from "./scope";

/** Template columns ↔ lead fields. `aliases` lets files with slightly different headers map automatically. */
const COLUMNS: (Column & { aliases: string[] })[] = [
  { key: "companyName", label: "Company Name", aliases: ["company", "organisation", "organization"] },
  { key: "contactPerson", label: "Contact Person", aliases: ["contact", "name", "contact name", "lead name"] },
  { key: "designation", label: "Designation", aliases: ["title", "role"] },
  { key: "phone", label: "Contact Number", aliases: ["phone", "mobile", "phone number", "contact no"] },
  { key: "email", label: "Email", aliases: ["email address", "e-mail"] },
  { key: "industry", label: "Industry", aliases: [] },
  { key: "website", label: "Website", aliases: ["company website", "url"] },
  { key: "location", label: "Location", aliases: ["city", "address"] },
  { key: "source", label: "Lead Source", aliases: ["source"] },
  { key: "market", label: "Market", aliases: ["domestic / international", "domestic or international", "region", "business"] },
  { key: "assigneeEmail", label: "Assigned Employee Email", aliases: ["assigned to", "assignee", "bdr email"] },
  { key: "remarks", label: "Remarks", aliases: ["notes", "comments"] },
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export async function importTemplate() {
  return toXlsx({ title: "Leads", columns: COLUMNS, rows: [] }, ["Fill one lead per row. Required: Company Name, Contact Person, Contact Number, Lead Source.", "Market: Domestic or International (leave empty to use the market chosen on the import page)."]);
}

type RowResult = { row: number; data: Record<string, string>; status: "valid" | "duplicate" | "error"; message?: string };

/**
 * Application Flows §D3. `commit=false` returns a preview (valid / duplicates / errors);
 * `commit=true` inserts the valid rows and returns the summary.
 */
/** "Domestic", "dom", "D", "International", "intl", "I"… → market key. */
function readMarket(value?: string): Market | null | undefined {
  const v = value?.trim().toLowerCase().replace(/[^a-z]/g, "");
  if (!v) return undefined;
  if (["domestic", "dom", "d", "india", "local"].includes(v)) return "domestic";
  if (["international", "intl", "int", "i", "overseas", "global", "export"].includes(v)) return "international";
  return null;
}

export async function importLeads(user: SessionUser, file: File | null, commit: boolean, defaultMarket?: string) {
  const fallback = MARKETS.values.includes(defaultMarket as Market) ? (defaultMarket as Market) : user.markets.length === 1 ? user.markets[0] : undefined;
  if (fallback && !user.markets.includes(fallback)) throw badRequest(`You don't work on ${MARKETS.label(fallback)} leads`, { market: "Not one of your markets" });
  if (!file || !file.size) throw badRequest("Choose a file to upload");
  if (file.size > IMPORT_MAX_BYTES) throw badRequest("File is larger than 5 MB");
  if (!/\.(xlsx|csv)$/i.test(file.name)) throw badRequest("Upload an .xlsx or .csv file");

  const raw = await readSpreadsheet(file);
  if (!raw.length) throw badRequest("No rows found. Use the template.");
  if (raw.length > IMPORT_MAX_ROWS) throw badRequest(`Up to ${IMPORT_MAX_ROWS} rows per file`);

  const results = await validateRows(user, raw.map(mapColumns), fallback);
  const summary = {
    total: results.length,
    valid: results.filter((r) => r.status === "valid").length,
    duplicates: results.filter((r) => r.status === "duplicate").length,
    errors: results.filter((r) => r.status === "error").length,
  };
  if (!commit) return { summary, rows: results.slice(0, 1000) };

  const inserted = await insertRows(user, results.filter((r) => r.status === "valid"));
  const job = await ImportJob.create({
    fileName: file.name,
    uploadedBy: user._id,
    totalRows: summary.total,
    inserted,
    duplicates: summary.duplicates,
    failed: summary.total - inserted - summary.duplicates,
    rowErrors: results.filter((r) => r.status !== "valid").map((r) => ({ row: r.row, message: r.message })),
    status: "completed",
  });
  await audit({ user: user._id, action: "import", entity: "lead", entityId: job._id, entityCode: file.name, changes: { inserted, ...summary } });
  return { summary: { ...summary, inserted }, rows: results.filter((r) => r.status !== "valid") };
}

/** Maps a raw spreadsheet row to lead field keys using header names and aliases. */
function mapColumns(raw: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const [header, value] of Object.entries(raw)) {
    const h = norm(header);
    const column = COLUMNS.find((c) => norm(c.label) === h || norm(c.key) === h || c.aliases.some((a) => norm(a) === h));
    if (column) out[column.key] = value;
  }
  return out;
}

async function validateRows(user: SessionUser, rows: Record<string, string>[], fallback?: Market): Promise<RowResult[]> {
  const lists = await getSettingLists();
  const ci = (list: string[], v?: string) => list.find((x) => x.toLowerCase() === v?.trim().toLowerCase());

  const assignees = await User.find(await assignableUserFilter(user)).select("email workMarket").lean();
  const assigneeByEmail = new Map(assignees.map((u) => [u.email, { id: String(u._id), markets: marketsOf(u.workMarket) }]));

  const parsed = rows.map((data, i) => {
    const row = i + 2; // spreadsheet row number (1 = header)
    const market = readMarket(data.market);
    if (market === null) return { row, data, status: "error" as const, message: `Market must be Domestic or International, not "${data.market}"` };
    if (!market && !fallback) return { row, data, status: "error" as const, message: "Market is empty — fill Domestic or International, or choose a default market" };
    if (market && !user.markets.includes(market)) return { row, data, status: "error" as const, message: `You don't work on ${MARKETS.label(market)} leads` };
    const input = { ...data, market: market ?? fallback, source: ci(lists.lead_sources, data.source) ?? data.source, industry: ci(lists.industries, data.industry) ?? data.industry };
    const result = leadSchema.safeParse(input);
    if (!result.success) return { row, data, status: "error" as const, message: result.error.issues[0].message };
    if (!lists.lead_sources.includes(result.data.source)) return { row, data, status: "error" as const, message: `Unknown lead source "${data.source}"` };
    if (result.data.industry && !lists.industries.includes(result.data.industry)) {
      return { row, data, status: "error" as const, message: `Unknown industry "${data.industry}"` };
    }
    const assigneeEmail = data.assigneeEmail?.trim().toLowerCase();
    if (assigneeEmail && !assigneeByEmail.has(assigneeEmail)) {
      return { row, data, status: "error" as const, message: `Unknown or unavailable employee "${data.assigneeEmail}"` };
    }
    const assignee = assigneeEmail ? assigneeByEmail.get(assigneeEmail) : undefined;
    if (assignee && !assignee.markets.includes(result.data.market)) {
      return { row, data, status: "error" as const, message: `${data.assigneeEmail} doesn't work on ${MARKETS.label(result.data.market)} leads` };
    }
    // International numbers keep their own country code; domestic ones get the Indian shortcuts.
    const lead = { ...result.data, phone: normalizePhone(result.data.phone, result.data.market) };
    return { row, data, status: "valid" as const, lead, assignee: assignee?.id };
  });

  // Duplicates against the database and within the file itself.
  const valid = parsed.filter((p) => p.status === "valid");
  const phones = valid.map((p) => p.lead!.phone);
  const emails = valid.map((p) => p.lead!.email).filter(Boolean) as string[];
  const existing = await Lead.find({ isDeleted: false, $or: [{ phone: { $in: phones } }, { email: { $in: emails } }] }).select("phone email leadCode").lean();
  const taken = new Map<string, string>();
  existing.forEach((l) => {
    taken.set(l.phone, l.leadCode);
    if (l.email) taken.set(l.email, l.leadCode);
  });

  return parsed.map((p) => {
    if (p.status !== "valid") return p;
    const keys = [p.lead!.phone, p.lead!.email].filter(Boolean) as string[];
    const clash = keys.map((k) => taken.get(k)).find(Boolean);
    if (clash) return { ...p, status: "duplicate" as const, message: clash.startsWith("row") ? `Same contact as ${clash}` : `Already in CRM as ${clash}` };
    keys.forEach((k) => taken.set(k, `row ${p.row}`));
    return p;
  }) as RowResult[];
}

async function insertRows(user: SessionUser, rows: RowResult[]) {
  const valid = rows as (RowResult & { lead: Record<string, unknown>; assignee?: string })[];
  if (!valid.length) return 0;
  const codes = await reserveCodes("lead", "LD", valid.length);
  const docs = valid.map((r, i) => ({ ...r.lead, leadCode: codes[i], createdBy: user._id }));

  let insertedDocs: { _id: unknown; leadCode: string }[] = [];
  for (let i = 0; i < docs.length; i += 500) {
    try {
      insertedDocs.push(...(await Lead.insertMany(docs.slice(i, i + 500), { ordered: false })));
    } catch (error) {
      // A concurrent insert may have taken a phone/email: keep the rows that did go in.
      const e = error as { insertedDocs?: { _id: unknown; leadCode: string }[] };
      insertedDocs.push(...(e.insertedDocs ?? []));
    }
  }
  insertedDocs = serialize(insertedDocs);

  await logActivity(insertedDocs.map((d) => ({ lead: String(d._id), type: "note" as const, user: user._id, description: `Imported by ${user.name}` })));

  // Assign in groups so each employee gets one summary notification.
  const idByCode = new Map(insertedDocs.map((d) => [d.leadCode, String(d._id)]));
  const groups = new Map<string, string[]>();
  valid.forEach((r, i) => {
    const id = idByCode.get(codes[i]);
    if (id && r.assignee) groups.set(r.assignee, [...(groups.get(r.assignee) ?? []), id]);
  });
  for (const [assignee, leadIds] of groups) {
    for (let i = 0; i < leadIds.length; i += 500) {
      await assignLeads(user, { leadIds: leadIds.slice(i, i + 500), toUserIds: [assignee] });
    }
  }
  return insertedDocs.length;
}

export async function importHistory(user: SessionUser) {
  // Everyone's imports for "all" scope — limited to uploaders of the viewer's market(s).
  const uploaders = user.scope === "all" && user.markets.length === 1 ? await User.find(workersIn(user.markets[0])).distinct("_id") : null;
  const rows = await ImportJob.find(user.scope !== "all" ? { uploadedBy: user._id } : uploaders ? { uploadedBy: { $in: uploaders } } : {})
    .sort({ createdAt: -1 })
    .limit(20)
    .populate("uploadedBy", "name")
    .lean();
  return serialize(rows);
}

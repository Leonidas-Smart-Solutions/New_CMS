import "server-only";
import { isValidObjectId } from "mongoose";
import type { SessionUser } from "@/lib/auth";
import {
  COMPANY_DOCUMENT_TYPES,
  DOCUMENT_AUDIENCES,
  calendarOf,
  type CompanyDocumentType,
  type DocumentAudience,
} from "@/lib/constants";
import { badRequest, forbidden, notFound, tooMany } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { rateLimit } from "@/lib/security";
import { deleteFile, putFile, signedUrl } from "@/lib/storage";
import { CompanyDocument, User } from "@/models";
import { audit } from "./audit.service";
import { checkDocumentFile } from "./employee-document.service";
import { notify } from "./notification.service";

/**
 * Company documents: policies, handbook, holiday list, forms… that HR shares on the Documents page.
 *
 *  - everyone: reads the documents meant for everyone and for their own team (their work calendar);
 *  - companyDocs.manage: uploads and removes them, for everyone or for one of their own markets, and
 *    sees every document within their markets.
 * Uploads and removals are audited; files stay private in Cloudinary behind 5-minute signed links.
 */

export const COMPANY_DOCUMENTS_MAX = 500;

/** Which audiences the actor can see. */
function audiencesFor(actor: SessionUser): DocumentAudience[] {
  return can(actor, "companyDocs.manage") ? ["all", ...actor.markets] : ["all", actor.calendar];
}

export type CompanyDocumentRow = {
  _id: string;
  category: CompanyDocumentType;
  title: string;
  description: string;
  audience: DocumentAudience;
  filename: string;
  size: number;
  uploadedBy: string;
  createdAt: string;
};

export async function listCompanyDocuments(actor: SessionUser): Promise<CompanyDocumentRow[]> {
  const rows = await CompanyDocument.find({ audience: { $in: audiencesFor(actor) } })
    .sort({ createdAt: -1 })
    .limit(COMPANY_DOCUMENTS_MAX)
    .populate("uploadedBy", "name")
    .lean();
  return rows.map((d) => ({
    _id: String(d._id),
    category: d.category,
    title: d.title,
    description: d.description ?? "",
    audience: d.audience,
    filename: d.filename,
    size: d.size,
    uploadedBy: (d.uploadedBy as unknown as { name?: string } | null)?.name ?? "",
    createdAt: (d.createdAt as Date).toISOString(),
  }));
}

/** Multipart: file, category, title, description (optional), audience, notify ("1" to tell the employees). */
export async function uploadCompanyDocument(actor: SessionUser, form: FormData) {
  if (!can(actor, "companyDocs.manage")) throw forbidden();
  const limit = rateLimit(`company-docs:${actor.id}`, 30, 60_000);
  if (!limit.ok) throw tooMany(`Wait ${limit.retryAfter} seconds before uploading more`);

  const category = String(form.get("category") ?? "");
  const title = String(form.get("title") ?? "").trim().slice(0, 120);
  const description = String(form.get("description") ?? "").trim().slice(0, 500);
  const audience = String(form.get("audience") || "all");
  if (!COMPANY_DOCUMENT_TYPES.values.includes(category as CompanyDocumentType)) throw badRequest("Choose the document type", { category: "Choose the document type" });
  if (!title) throw badRequest("Give the document a title", { title: "Required" });
  if (!DOCUMENT_AUDIENCES.values.includes(audience as DocumentAudience)) throw badRequest("Choose who can see it", { audience: "Choose who can see it" });
  if (audience !== "all" && !actor.markets.includes(audience as SessionUser["calendar"])) {
    throw forbidden(`You can't share documents with the ${DOCUMENT_AUDIENCES.label(audience)}`);
  }
  if ((await CompanyDocument.countDocuments()) >= COMPANY_DOCUMENTS_MAX) throw badRequest(`There are already ${COMPANY_DOCUMENTS_MAX} company documents — remove old ones first`);
  const { file, filename, contentType } = checkDocumentFile(form.get("file"));

  const storageId = await putFile("company-documents", filename, Buffer.from(await file.arrayBuffer()));
  const doc = await CompanyDocument.create({
    category: category as CompanyDocumentType,
    title,
    description: description || undefined,
    audience: audience as DocumentAudience,
    filename,
    contentType,
    size: file.size,
    storageId,
    uploadedBy: actor._id,
  }).catch(async (e): Promise<never> => {
    await deleteFile(storageId); // don't leave an orphan in storage
    throw e;
  });
  await audit({
    user: actor._id,
    action: "create",
    entity: "company_document",
    entityId: String(doc._id),
    entityCode: title,
    changes: { document: { from: null, to: `${COMPANY_DOCUMENT_TYPES.label(category)}: ${filename} (${DOCUMENT_AUDIENCES.label(audience)})` } },
  });

  if (form.get("notify") === "1") {
    const people = await User.find({ isActive: true, _id: { $ne: actor._id } }).select("workMarket calendar").lean();
    const ids = people.filter((u) => audience === "all" || calendarOf(u) === audience).map((u) => String(u._id));
    await notify(ids, { type: "company_document", title: "New company document", message: `${actor.name} shared “${title}”.`, link: "/documents" }).catch(() => {});
  }
  return { _id: String(doc._id) };
}

async function findVisible(actor: SessionUser, id: string) {
  if (!isValidObjectId(id)) throw notFound("Document");
  const doc = await CompanyDocument.findOne({ _id: id, audience: { $in: audiencesFor(actor) } }).lean();
  if (!doc) throw notFound("Document");
  return doc;
}

export async function deleteCompanyDocument(actor: SessionUser, id: string) {
  if (!can(actor, "companyDocs.manage")) throw forbidden();
  const doc = await findVisible(actor, id);
  await CompanyDocument.deleteOne({ _id: doc._id });
  await deleteFile(doc.storageId);
  await audit({
    user: actor._id,
    action: "delete",
    entity: "company_document",
    entityId: String(doc._id),
    entityCode: doc.title,
    changes: { document: { from: `${COMPANY_DOCUMENT_TYPES.label(doc.category)}: ${doc.filename}`, to: null } },
  });
}

/** A signed link valid for 5 minutes, for a document the actor can see. */
export async function companyDocumentLink(actor: SessionUser, id: string, download: boolean) {
  const doc = await findVisible(actor, id);
  return signedUrl(doc.storageId, { download, seconds: 300, filename: doc.filename });
}

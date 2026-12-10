import "server-only";
import { isValidObjectId, type Types } from "mongoose";
import type { SessionUser } from "@/lib/auth";
import { EMPLOYEE_DOCUMENT_TYPES, MARKETS, calendarOf, marketsOf, type EmployeeDocumentType } from "@/lib/constants";
import { badRequest, forbidden, notFound, tooMany } from "@/lib/errors";
import { can, mayManageRole } from "@/lib/permissions";
import { rateLimit } from "@/lib/security";
import { deleteFile, putFile, signedUrl } from "@/lib/storage";
import { EmployeeDocument, User } from "@/models";
import { audit } from "./audit.service";
import { notify } from "./notification.service";
import { getRole } from "./role.service";

/**
 * Employee documents kept by HR (ID proofs, offer letters, …), stored privately in Cloudinary.
 *
 * Who may do what:
 *  - everyone: see and download their own documents (Profile page);
 *  - documents.view: see the documents of employees they could manage (same team unless their scope
 *    is "all", within their markets, and never someone whose role holds admin powers they lack);
 *  - documents.manage: also upload and delete them. Their own documents only with people.editSelf.
 * Every upload, deletion and download is written to the audit log.
 */

export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
const DOCUMENT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
export const DOCUMENT_ACCEPT = Object.keys(DOCUMENT_TYPES).map((e) => `.${e}`).join(",");

/** Validates an uploaded document (size, allowed type) and returns a safe file name. Also used for company documents. */
export function checkDocumentFile(file: FormDataEntryValue | null) {
  if (!(file instanceof File) || !file.size) throw badRequest("Choose a file to upload", { file: "Choose a file" });
  if (file.size > DOCUMENT_MAX_BYTES) throw badRequest("The file must be 10 MB or smaller", { file: "Larger than 10 MB" });
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const contentType = DOCUMENT_TYPES[ext];
  if (!contentType) throw badRequest("Upload a PDF, image (JPG, PNG, WEBP), Word or Excel file", { file: "This file type isn't allowed" });
  const filename = file.name.replace(/[\\/:*?"<>|\r\n]+/g, "_").slice(0, 120);
  return { file, filename, contentType };
}

type Target = { _id: Types.ObjectId; name: string; employeeCode: string; role: string; team?: unknown; workMarket?: string | null; calendar?: string | null };

/** Loads the employee and checks the actor may see (or change) their documents. */
async function access(actor: SessionUser, userId: string, mode: "view" | "manage"): Promise<Target> {
  if (!isValidObjectId(userId)) throw notFound("Employee");
  const target = await User.findById(userId).select("name employeeCode role team workMarket calendar").lean<Target>();
  if (!target) throw notFound("Employee");

  if (String(target._id) === actor.id) {
    if (mode === "view") return target;
    if (!can(actor, "documents.manage") || !can(actor, "people.editSelf")) throw forbidden("Someone in HR needs to change your documents");
    return target;
  }

  if (!can(actor, mode === "view" ? "documents.view" : "documents.manage")) throw forbidden();
  // Outside their team (without "all" scope) or their markets, the employee doesn't exist for them.
  if (actor.scope !== "all" && String(target.team ?? "") !== String(actor.team ?? "")) throw notFound("Employee");
  if (!actor.markets.includes(calendarOf(target))) throw notFound("Employee");
  if (mode === "manage") {
    const other = marketsOf(target.workMarket).find((m) => !actor.markets.includes(m));
    if (other) throw forbidden(`${target.name} also works on ${MARKETS.label(other)} — ask someone who works on both markets`);
  }
  const role = await getRole(target.role);
  if (role && !mayManageRole(actor, role)) throw forbidden(`Only someone with all of the ${role.name} role's admin powers can see these documents`);
  return target;
}

export type EmployeeDocumentRow = {
  _id: string;
  category: EmployeeDocumentType;
  title: string;
  filename: string;
  size: number;
  uploadedBy: string;
  createdAt: string;
};

export async function listDocuments(actor: SessionUser, userId: string): Promise<EmployeeDocumentRow[]> {
  const target = await access(actor, userId, "view");
  const rows = await EmployeeDocument.find({ user: target._id }).sort({ createdAt: -1 }).populate("uploadedBy", "name").lean();
  return rows.map((d) => ({
    _id: String(d._id),
    category: d.category,
    title: d.title ?? "",
    filename: d.filename,
    size: d.size,
    uploadedBy: (d.uploadedBy as unknown as { name?: string } | null)?.name ?? "",
    createdAt: (d.createdAt as Date).toISOString(),
  }));
}

/** Multipart: file, category, title (optional). */
export async function uploadDocument(actor: SessionUser, userId: string, form: FormData) {
  const target = await access(actor, userId, "manage");
  const limit = rateLimit(`docs:${actor.id}`, 30, 60_000);
  if (!limit.ok) throw tooMany(`Wait ${limit.retryAfter} seconds before uploading more`);

  const category = String(form.get("category") ?? "");
  const title = String(form.get("title") ?? "").trim().slice(0, 120);
  if (!EMPLOYEE_DOCUMENT_TYPES.values.includes(category as EmployeeDocumentType)) throw badRequest("Choose the document type", { category: "Choose the document type" });
  const { file, filename, contentType } = checkDocumentFile(form.get("file"));

  const storageId = await putFile(`employee-documents/${String(target._id)}`, filename, Buffer.from(await file.arrayBuffer()));
  const doc = await EmployeeDocument.create({
    user: target._id,
    category: category as EmployeeDocumentType,
    title: title || undefined,
    filename,
    contentType,
    size: file.size,
    storageId,
    uploadedBy: actor._id,
  }).catch(async (e): Promise<never> => {
    await deleteFile(storageId); // don't leave an orphan in storage
    throw e;
  });
  const label = EMPLOYEE_DOCUMENT_TYPES.label(category);
  await audit({ user: actor._id, action: "create", entity: "user", entityId: String(target._id), entityCode: target.employeeCode, changes: { document: { from: null, to: `${label}: ${filename}` } } });
  if (String(target._id) !== actor.id) {
    await notify([String(target._id)], { type: "document_added", title: "Document added", message: `${actor.name} added “${title || label}” to your profile.`, link: "/profile" }).catch(() => {});
  }
  return { _id: String(doc._id) };
}

export async function deleteDocument(actor: SessionUser, userId: string, documentId: string) {
  const target = await access(actor, userId, "manage");
  if (!isValidObjectId(documentId)) throw notFound("Document");
  const doc = await EmployeeDocument.findOneAndDelete({ _id: documentId, user: target._id }).lean();
  if (!doc) throw notFound("Document");
  await deleteFile(doc.storageId);
  await audit({
    user: actor._id,
    action: "delete",
    entity: "user",
    entityId: String(target._id),
    entityCode: target.employeeCode,
    changes: { document: { from: `${EMPLOYEE_DOCUMENT_TYPES.label(doc.category)}: ${doc.filename}`, to: null } },
  });
}

/** A signed link valid for 5 minutes, after the permission check; opening or downloading is audited. */
export async function documentLink(actor: SessionUser, userId: string, documentId: string, download: boolean) {
  const target = await access(actor, userId, "view");
  if (!isValidObjectId(documentId)) throw notFound("Document");
  const doc = await EmployeeDocument.findOne({ _id: documentId, user: target._id }).select("storageId filename category").lean();
  if (!doc) throw notFound("Document");
  await audit({ user: actor._id, action: "export", entity: "user", entityId: String(target._id), entityCode: target.employeeCode, changes: { document: { from: null, to: `${download ? "Downloaded" : "Opened"} ${doc.filename}` } } });
  return signedUrl(doc.storageId, { download, seconds: 300, filename: doc.filename });
}

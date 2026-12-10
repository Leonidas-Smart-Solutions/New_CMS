import "server-only";
import { Types, isValidObjectId } from "mongoose";
import { z } from "zod";
import type { SessionUser } from "@/lib/auth";
import { addDays, startOfDay } from "@/lib/dates";
import { badRequest, notFound, tooMany } from "@/lib/errors";
import { MailSession, isRateLimitError, mailConfig, mailErrorMessage, type OutgoingMail } from "@/lib/mailer";
import { deleteFile, getFile, putFile } from "@/lib/storage";
import { can } from "@/lib/permissions";
import { rateLimit } from "@/lib/security";
import type { SearchParams } from "@/lib/query";
import { parse } from "@/lib/validation";
import { EmailMessage, JobRun, Lead, StoredFile, User, type EmailMessageDoc } from "@/models";
import { logActivity } from "./activity.service";
import { audit } from "./audit.service";
import { getEmailTemplate, loadSender, renderEmail } from "./email-template.service";
import { runJob } from "./jobs.service";
import { findLead } from "./lead-access";
import { listFilter } from "./lead.service";
import { scopeFor } from "./scope";

/**
 * Sending outreach emails from the shared company mailbox (lib/mailer.ts):
 *  - single: "Send" in the Generate email window on a lead — sent straight away.
 *  - bulk:   pick leads → each gets the template filled in → queued, then sent one at a time
 *            with a pause between messages by the queue worker below.
 * Every email is an EmailMessage row and a line on the lead's timeline.
 */

// ------------------------------------------------------------------ Files: limits and types

/** The old single brochure (before the shared library); moved into the library on first use. */
const LEGACY_BROCHURE_KEY = "email_brochure";
/** Largest single file; Cloudinary's free plan also caps raw files at 10 MB. On Vercel, request bodies over 4.5 MB are refused regardless. */
export const FILE_MAX_BYTES = 10 * 1024 * 1024;
const ATTACHMENT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
  txt: "text/plain",
  zip: "application/zip",
};
/** Files on one email (shared + own): count, and combined size (≈ 20 MB once encoded; providers refuse ~25 MB+). */
export const ATTACHMENTS_MAX = 8;
const ATTACHMENTS_MAX_TOTAL = 15 * 1024 * 1024;
/** Per employee per 24 h, so uploads can't be used to fill storage. */
const UPLOADS_PER_DAY = 50;
const UPLOAD_BYTES_PER_DAY = 100 * 1024 * 1024;

/** Checks an uploaded file against the size limit and allowed types; returns what gets stored. */
async function readUpload(file: File | null) {
  if (!file || !file.size) throw badRequest("Choose a file to upload");
  if (file.size > FILE_MAX_BYTES) throw badRequest("The file must be 10 MB or smaller");
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const contentType = ATTACHMENT_TYPES[ext];
  if (!contentType) throw badRequest(`This file type can't be attached — use ${Object.keys(ATTACHMENT_TYPES).join(", ").toUpperCase()}`);
  const filename = file.name.replace(/[\\/:*?"<>|\r\n]+/g, "_").slice(0, 120);
  return { filename, contentType, size: file.size, data: Buffer.from(await file.arrayBuffer()) };
}

// ------------------------------------------------------------------ Shared files library

/**
 * Files a manager uploads once (brochure, price list, case study…) that everyone can attach.
 * Removing one hides it at once; the file itself is deleted by cleanupAttachments once no queued
 * or recent email needs it (it becomes "temporary").
 */
export type SharedFile = { id: string; title: string; filename: string; size: number; isDefault: boolean; uploadedBy: string; updatedAt: string };

/** Moves the old single brochure into the library (ticked by default, like before). */
async function migrateLegacyBrochure() {
  const legacy = await StoredFile.findOne({ key: LEGACY_BROCHURE_KEY }).select("_id").lean();
  if (!legacy) return;
  await StoredFile.updateOne(
    { _id: legacy._id, key: LEGACY_BROCHURE_KEY },
    { $set: { key: `library:${legacy._id.toHexString()}`, library: true, isDefault: true, title: "Brochure", temporary: false } },
  );
}

export async function listSharedFiles(): Promise<SharedFile[]> {
  await migrateLegacyBrochure();
  const rows = await StoredFile.find({ library: true }).sort({ isDefault: -1, title: 1 }).populate("createdBy", "name").lean();
  return rows.map((f) => ({
    id: String(f._id),
    title: f.title || f.filename,
    filename: f.filename,
    size: f.size,
    isDefault: Boolean(f.isDefault),
    uploadedBy: (f.createdBy as unknown as { name?: string } | null)?.name ?? "",
    updatedAt: (f.updatedAt as Date).toISOString(),
  }));
}

const titleField = z.string().trim().max(80, "Keep the name under 80 characters");

/** Multipart: file, title (optional, defaults to the file name), isDefault ("true"). */
export async function addSharedFile(actor: SessionUser, form: FormData) {
  const file = form.get("file");
  const upload = await readUpload(file instanceof File ? file : null);
  const title = parse(titleField, String(form.get("title") ?? "")) || upload.filename.replace(/\.[^.]+$/, "");
  if ((await StoredFile.countDocuments({ library: true })) >= 30) throw badRequest("The library holds up to 30 files — remove one you no longer use first");
  const storageId = await putFile("email/library", upload.filename, upload.data);
  const id = new Types.ObjectId();
  await StoredFile.create({
    _id: id,
    key: `library:${id.toHexString()}`,
    filename: upload.filename,
    contentType: upload.contentType,
    size: upload.size,
    storageId,
    createdBy: actor._id,
    library: true,
    title,
    isDefault: form.get("isDefault") === "true",
  }).catch(async (e): Promise<never> => {
    await deleteFile(storageId);
    throw e;
  });
  await audit({ user: actor._id, action: "create", entity: "setting", entityCode: "email_files", changes: { file: { from: null, to: `${title} (${upload.filename})` } } });
  return listSharedFiles();
}

/** Body: { title?, isDefault? } */
export async function updateSharedFile(actor: SessionUser, id: string, body: unknown) {
  const input = parse(z.object({ title: titleField.min(1, "Enter a name").optional(), isDefault: z.boolean().optional() }), body);
  if (!isValidObjectId(id)) throw notFound("File");
  const before = await StoredFile.findOneAndUpdate({ _id: id, library: true }, { $set: input }).select("title isDefault").lean();
  if (!before) throw notFound("File");
  await audit({ user: actor._id, action: "update", entity: "setting", entityCode: "email_files", changes: { file: { from: before.title, to: input.title ?? before.title }, ...(input.isDefault !== undefined ? { isDefault: { from: before.isDefault, to: input.isDefault } } : {}) } });
  return listSharedFiles();
}

export async function removeSharedFile(actor: SessionUser, id: string) {
  if (!isValidObjectId(id)) throw notFound("File");
  // Hidden now; deleted from storage later, once no queued or recent email needs it.
  const removed = await StoredFile.findOneAndUpdate({ _id: id, library: true }, { $set: { library: false, isDefault: false, temporary: true } }).select("title filename").lean();
  if (!removed) throw notFound("File");
  await audit({ user: actor._id, action: "delete", entity: "setting", entityCode: "email_files", changes: { file: { from: `${removed.title} (${removed.filename})`, to: null } } });
  return listSharedFiles();
}

type MailAttachment = NonNullable<OutgoingMail["attachments"]>[number];

/** A stored file's bytes: from Cloudinary, or from the database for files saved before the move. */
async function toAttachment(f: { _id: unknown; filename: string; contentType: string; storageId?: string | null }): Promise<MailAttachment> {
  if (f.storageId) return { filename: f.filename, content: await getFile(f.storageId), contentType: f.contentType };
  const legacy = await StoredFile.findById(f._id).select("+data").lean();
  if (!legacy?.data) throw new Error(`The file ${f.filename} is missing — attach it again`);
  return { filename: f.filename, content: Buffer.from(legacy.data as Buffer), contentType: f.contentType };
}

/** Emails queued before the library with "attach brochure" ticked: the brochure, i.e. the default shared files now. */
async function loadBrochure(): Promise<MailAttachment[]> {
  const files = await StoredFile.find({ $or: [{ key: LEGACY_BROCHURE_KEY }, { library: true, isDefault: true }] }).lean();
  return Promise.all(files.map(toAttachment));
}

// ------------------------------------------------------------------ Files attached while writing

export type UploadedAttachment = { id: string; filename: string; size: number };

/** Stores a file picked in the send window / bulk page; the email refers to it by id when sent. */
export async function uploadAttachment(user: SessionUser, file: File | null): Promise<UploadedAttachment> {
  const limit = rateLimit(`attach:${user.id}`, 30, 60_000);
  if (!limit.ok) throw tooMany(`Wait ${limit.retryAfter} seconds before attaching more files`);
  const upload = await readUpload(file);
  // Each upload is kept for a while, so cap what one person can store per day.
  const [used] = await StoredFile.aggregate<{ n: number; bytes: number }>([
    // Only their own uploads: removed shared files also become temporary, but aren't this quota's business.
    { $match: { temporary: true, key: /^attachment:/, createdBy: user._id, createdAt: { $gte: addDays(new Date(), -1) } } },
    { $group: { _id: null, n: { $sum: 1 }, bytes: { $sum: "$size" } } },
  ]);
  if (used && (used.n >= UPLOADS_PER_DAY || used.bytes + upload.size > UPLOAD_BYTES_PER_DAY)) {
    throw tooMany("You've attached a lot of files today — reuse the ones you attached, or try again tomorrow");
  }
  const storageId = await putFile("email/attachments", upload.filename, upload.data);
  const id = new Types.ObjectId();
  await StoredFile.create({ _id: id, key: `attachment:${id.toHexString()}`, filename: upload.filename, contentType: upload.contentType, size: upload.size, storageId, createdBy: user._id, temporary: true });
  return { id: id.toHexString(), filename: upload.filename, size: upload.size };
}

const attachmentIdsField = z
  .array(z.string().refine(isValidObjectId, "Invalid attachment"))
  .max(ATTACHMENTS_MAX, `Attach at most ${ATTACHMENTS_MAX} files`)
  .optional();

/**
 * The files for an email: shared library files and the user's own uploads (nobody else's), checked for
 * existence and combined size. `attachBrochure` (older clients) adds the library's default files.
 */
async function claimAttachments(user: SessionUser, ids: string[] | undefined, attachBrochure = false) {
  const wanted = new Set(ids ?? []);
  if (attachBrochure) for (const f of await StoredFile.find({ library: true, isDefault: true }).select("_id").lean()) wanted.add(String(f._id));
  const unique = [...wanted];
  if (!unique.length) return [];
  if (unique.length > ATTACHMENTS_MAX) throw badRequest(`Attach at most ${ATTACHMENTS_MAX} files`);
  const files = await StoredFile.find({ _id: { $in: unique }, $or: [{ library: true }, { temporary: true, createdBy: user._id }] }).select("size").lean();
  if (files.length !== unique.length) throw badRequest("An attached file is no longer available — remove it and attach it again");
  if (files.reduce((n, f) => n + f.size, 0) > ATTACHMENTS_MAX_TOTAL) throw badRequest("Attachments together must be 15 MB or smaller");
  return unique.map((id) => new Types.ObjectId(id));
}

/** Attachment bytes by id, cached per run so a bulk batch downloads each file once. */
async function loadAttachments(ids: Types.ObjectId[], cache = new Map<string, MailAttachment>()) {
  const missing = ids.filter((id) => !cache.has(String(id)));
  if (missing.length) {
    const files = await StoredFile.find({ _id: { $in: missing } }).lean();
    for (const f of files) cache.set(String(f._id), await toAttachment(f));
  }
  const out = ids.map((id) => cache.get(String(id)));
  if (out.some((a) => !a)) throw new Error("An attached file is missing — it may have been removed");
  return out as MailAttachment[];
}

/** Days a sent email's attachment is kept (so "Retry failed" and a resend shortly after still work). */
const ATTACHMENT_KEEP_DAYS = 7;

/**
 * Removes uploaded attachments nobody needs any more (from Cloudinary and the database): older than a
 * day and not used by an email still waiting to go out (or failed recently, so it can be retried).
 */
export async function cleanupAttachments() {
  const candidates = await StoredFile.find({ temporary: true, createdAt: { $lt: addDays(new Date(), -1) } }).select("_id storageId").limit(200).lean();
  if (!candidates.length) return 0;
  const inUse = await EmailMessage.distinct("attachments", {
    attachments: { $in: candidates.map((f) => f._id) },
    $or: [{ status: { $in: ["queued", "sending"] } }, { updatedAt: { $gte: addDays(new Date(), -ATTACHMENT_KEEP_DAYS) } }],
  });
  const keep = new Set(inUse.map(String));
  const drop = candidates.filter((f) => !keep.has(String(f._id)));
  for (const f of drop) await deleteFile(f.storageId);
  const { deletedCount } = await StoredFile.deleteMany({ _id: { $in: drop.map((f) => f._id) }, temporary: true });
  return deletedCount;
}

// ------------------------------------------------------------------ Shared

function assertConfigured() {
  if (!mailConfig().configured) throw badRequest("Sending from the CRM isn't set up yet — an admin needs to add the company mailbox (MAIL_USER / MAIL_PASSWORD).");
}

const subjectField = z.string({ error: "Subject is required" }).trim().min(3, "Subject is required").max(200, "Keep the subject under 200 characters");
const bodyField = z.string({ error: "Message is required" }).trim().min(20, "Write the message").max(10_000, "Keep the email under 10,000 characters");

async function noteOnTimeline(msg: Pick<EmailMessageDoc, "_id" | "lead" | "subject" | "to" | "createdBy" | "batch">) {
  const lead = await Lead.findById(msg.lead).select("client").lean();
  await logActivity({
    lead: msg.lead,
    client: lead?.client,
    type: "email",
    user: msg.createdBy,
    description: `Email sent to ${msg.to}: “${msg.subject}”`,
    meta: { emailId: msg._id, bulk: Boolean(msg.batch) },
  });
}

/** Admin check: logs in to SMTP (and IMAP) and sends a test email to the admin's own address. */
export async function testMailbox(user: SessionUser) {
  assertConfigured();
  const limit = rateLimit(`mailtest:${user.id}`, 5, 60_000);
  if (!limit.ok) throw tooMany(`Wait ${limit.retryAfter} seconds before testing again`);
  const sender = await loadSender(user);
  const session = new MailSession();
  try {
    await session.verify();
    const result = await session.send({
      to: sender.email,
      toName: sender.name,
      subject: "CRM mailbox test",
      text: `Hello ${sender.name},\n\nThis is a test email from the CRM. Sending through ${mailConfig().user} works.\n\nYou can delete this message.`,
    });
    return { to: sender.email, savedToSent: result.savedToSent, sentFolderError: result.sentFolderError ?? null };
  } catch (e) {
    throw badRequest(mailErrorMessage(e));
  } finally {
    await session.close();
  }
}

// ------------------------------------------------------------------ Single send

/** Sends the (possibly edited) email to one lead now. Body: { subject, body, attachmentIds } (shared library + own uploads) */
export async function sendLeadEmail(user: SessionUser, leadId: string, body: unknown) {
  assertConfigured();
  const input = parse(z.object({ subject: subjectField, body: bodyField, attachBrochure: z.boolean().optional(), attachmentIds: attachmentIdsField }), body);
  const lead = await findLead(user, leadId);
  if (!lead.email) throw badRequest("This lead has no email address — add one with Edit first");
  // Stops double clicks and scripted loops (bulk sending has its own paced queue).
  const limit = rateLimit(`email:${user.id}`, 20, 60_000);
  if (!limit.ok) throw tooMany(`You've sent a lot of emails just now — wait ${limit.retryAfter} seconds`);
  // The mailbox's daily limit covers every email from it (providers suspend mailboxes that go over), not just bulk.
  const { dailyLimit } = mailConfig();
  const today = await EmailMessage.countDocuments({ $or: [{ status: "sent", sentAt: { $gte: startOfDay() } }, { status: "sending" }] });
  if (today >= dailyLimit) throw tooMany(`The company mailbox has reached today's limit of ${dailyLimit} emails — try again tomorrow`);

  const [sender, attachments] = await Promise.all([loadSender(user), claimAttachments(user, input.attachmentIds, input.attachBrochure)]);
  const msg = await EmailMessage.create({
    lead: lead._id,
    to: lead.email,
    toName: lead.contactPerson,
    subject: input.subject,
    body: input.body,
    attachBrochure: false,
    attachments,
    status: "sending",
    startedAt: new Date(),
    attempts: 1,
    createdBy: user._id,
  });

  const session = new MailSession();
  try {
    const result = await session.send({
      to: msg.to,
      toName: msg.toName ?? undefined,
      subject: msg.subject,
      text: msg.body,
      replyTo: sender.email,
      attachments: await loadAttachments(attachments),
    });
    // From here on the email is out: bookkeeping errors must not report it as failed.
    await EmailMessage.updateOne({ _id: msg._id }, { status: "sent", sentAt: new Date(), messageId: result.messageId, savedToSent: result.savedToSent }).catch((e) => console.error("[mail] status update failed", e));
    await noteOnTimeline(msg).catch((e) => console.error("[mail] timeline note failed", e));
    return { sent: true, to: msg.to, savedToSent: result.savedToSent, sentFolderError: result.sentFolderError ?? null };
  } catch (e) {
    const message = mailErrorMessage(e);
    await EmailMessage.updateOne({ _id: msg._id }, { status: "failed", error: message });
    throw badRequest(`The email wasn't sent: ${message}`);
  } finally {
    await session.close();
  }
}

/** Last emails sent to a lead from the CRM (shown in the Generate email window). */
export async function leadEmailHistory(user: SessionUser, leadId: string) {
  const lead = await findLead(user, leadId);
  const rows = await EmailMessage.find({ lead: lead._id, status: { $in: ["sent", "queued", "sending"] } })
    .sort({ createdAt: -1 })
    .limit(5)
    .select("subject status sentAt createdAt")
    .lean();
  return rows.map((r) => ({ subject: r.subject, status: r.status, at: ((r.sentAt ?? r.createdAt) as Date).toISOString() }));
}

// ------------------------------------------------------------------ Bulk

/** Most leads one bulk send can take (keeps the page and the insert reasonable). */
export const BULK_MAX = 500;

export type BulkCandidate = {
  _id: string;
  leadCode: string;
  companyName: string;
  contactPerson: string;
  email: string;
  status: string;
  lastEmailedAt: string | null;
  inQueue: boolean;
};

/** Leads matching the leads-list filters that have an email address, with when each was last emailed. */
export async function bulkEmailCandidates(user: SessionUser, params: SearchParams) {
  const filter: Record<string, unknown> = { ...(await listFilter(user, params)), isDeleted: false };
  const withEmail: Record<string, unknown> = { ...filter, email: { $type: "string", $ne: "" } };
  const [rows, matching, total] = await Promise.all([
    Lead.find(withEmail).sort({ createdAt: -1, _id: -1 }).limit(BULK_MAX).select("leadCode companyName contactPerson email status").lean(),
    Lead.countDocuments(filter),
    Lead.countDocuments(withEmail),
  ]);
  const ids = rows.map((r) => r._id);
  const [sent, queued] = await Promise.all([
    EmailMessage.aggregate<{ _id: Types.ObjectId; at: Date }>([
      { $match: { lead: { $in: ids }, status: "sent" } },
      { $group: { _id: "$lead", at: { $max: "$sentAt" } } },
    ]),
    EmailMessage.distinct("lead", { lead: { $in: ids }, status: { $in: ["queued", "sending"] } }),
  ]);
  const lastSent = new Map(sent.map((s) => [String(s._id), s.at]));
  const inQueue = new Set(queued.map(String));
  const leads: BulkCandidate[] = rows.map((r) => ({
    _id: String(r._id),
    leadCode: r.leadCode,
    companyName: r.companyName,
    contactPerson: r.contactPerson,
    email: r.email!,
    status: r.status,
    lastEmailedAt: lastSent.get(String(r._id))?.toISOString() ?? null,
    inQueue: inQueue.has(String(r._id)),
  }));
  return { leads, total, withoutEmail: matching - total, capped: total > BULK_MAX };
}

const bulkSchema = z.object({
  leadIds: z.array(z.string().refine(isValidObjectId, "Invalid lead")).min(1, "Select at least one lead").max(BULK_MAX, `Send to at most ${BULK_MAX} leads at a time`),
  subject: subjectField,
  body: bodyField,
  attachBrochure: z.boolean().optional(),
  attachmentIds: attachmentIdsField,
  /** Also email leads that were already emailed before. */
  resend: z.boolean().optional(),
});

/** Fills the template for every selected lead and queues the emails. */
export async function queueBulkEmails(user: SessionUser, body: unknown) {
  assertConfigured();
  const input = parse(bulkSchema, body);
  const ids = [...new Set(input.leadIds)].map((id) => new Types.ObjectId(id));
  const [leads, template, sender, attachments] = await Promise.all([
    Lead.find({ _id: { $in: ids }, isDeleted: false, ...(await scopeFor(user, "lead")) })
      .select("companyName contactPerson designation industry location email")
      .lean(),
    getEmailTemplate(),
    loadSender(user),
    claimAttachments(user, input.attachmentIds, input.attachBrochure),
  ]);
  const [alreadySent, alreadyQueued] = await Promise.all([
    input.resend ? Promise.resolve([]) : EmailMessage.distinct("lead", { lead: { $in: ids }, status: "sent" }),
    EmailMessage.distinct("lead", { lead: { $in: ids }, status: { $in: ["queued", "sending"] } }),
  ]);
  const skipSent = new Set(alreadySent.map(String));
  const skipQueued = new Set(alreadyQueued.map(String));

  const batch = new Types.ObjectId().toHexString();
  const skipped = { noEmail: 0, alreadySent: 0, alreadyQueued: 0, notFound: ids.length - leads.length };
  const docs = [];
  for (const lead of leads) {
    if (!lead.email) skipped.noEmail++;
    else if (skipQueued.has(String(lead._id))) skipped.alreadyQueued++;
    else if (skipSent.has(String(lead._id))) skipped.alreadySent++;
    else {
      const rendered = renderEmail(input, lead, sender, template);
      docs.push({
        lead: lead._id,
        to: lead.email,
        toName: lead.contactPerson,
        ...rendered,
        attachBrochure: false,
        attachments,
        status: "queued" as const,
        batch,
        createdBy: user._id,
      });
    }
  }
  if (docs.length) {
    await EmailMessage.insertMany(docs);
    await audit({ user: user._id, action: "create", entity: "email_batch", entityCode: batch, changes: { queued: { from: null, to: docs.length }, subject: { from: null, to: input.subject } } });
  }
  return { batch: docs.length ? batch : null, queued: docs.length, skipped };
}

/** Bulk batches the user can see: their own, or everyone's for admins. */
const batchOwner = (user: SessionUser) => (can(user, "settings.manage") ? {} : { createdBy: user._id });

type Counts = Record<"queued" | "sending" | "sent" | "failed" | "cancelled", number>;
const emptyCounts = (): Counts => ({ queued: 0, sending: 0, sent: 0, failed: 0, cancelled: 0 });

/** Recent bulk batches with progress, plus the queue's state (daily limit, pause). */
export async function emailQueueOverview(user: SessionUser) {
  const groups = await EmailMessage.aggregate<{ _id: { batch: string; status: keyof Counts }; n: number; subject: string; createdAt: Date; createdBy: Types.ObjectId }>([
    { $match: { batch: { $ne: null }, ...batchOwner(user), createdAt: { $gte: addDays(new Date(), -30) } } },
    { $group: { _id: { batch: "$batch", status: "$status" }, n: { $sum: 1 }, subject: { $first: "$subject" }, createdAt: { $min: "$createdAt" }, createdBy: { $first: "$createdBy" } } },
  ]);
  const batches = new Map<string, { batch: string; subject: string; createdAt: Date; createdBy: string; counts: Counts }>();
  for (const g of groups) {
    const b = batches.get(g._id.batch) ?? { batch: g._id.batch, subject: g.subject, createdAt: g.createdAt, createdBy: String(g.createdBy), counts: emptyCounts() };
    b.counts[g._id.status] += g.n;
    if (g.createdAt < b.createdAt) b.createdAt = g.createdAt;
    batches.set(g._id.batch, b);
  }
  const list = [...batches.values()].sort((a, b) => +b.createdAt - +a.createdAt).slice(0, 10);
  return { batches: list.map((b) => ({ ...b, createdAt: b.createdAt.toISOString() })), queue: await queueState() };
}

/** Failed emails of one batch, with the reason. */
export async function batchFailures(user: SessionUser, batch: string) {
  const rows = await EmailMessage.find({ batch, status: "failed", ...batchOwner(user) })
    .sort({ updatedAt: -1 })
    .limit(200)
    .populate("lead", "companyName leadCode")
    .select("to error lead")
    .lean();
  return rows.map((r) => {
    const lead = r.lead as unknown as { _id: Types.ObjectId; companyName: string; leadCode: string } | null;
    return { to: r.to, error: r.error ?? "", leadId: lead ? String(lead._id) : null, company: lead?.companyName ?? "" };
  });
}

/** Stops the emails of a batch that haven't gone out yet. */
export async function cancelBatch(user: SessionUser, batch: string) {
  const { modifiedCount } = await EmailMessage.updateMany({ batch, status: "queued", ...batchOwner(user) }, { status: "cancelled" });
  if (!modifiedCount && !(await EmailMessage.exists({ batch, ...batchOwner(user) }))) throw notFound("Batch");
  return { cancelled: modifiedCount };
}

/** Puts a batch's failed emails back in the queue. */
export async function retryBatch(user: SessionUser, batch: string) {
  const { modifiedCount } = await EmailMessage.updateMany({ batch, status: "failed", ...batchOwner(user) }, { status: "queued", error: null });
  return { requeued: modifiedCount };
}

// ------------------------------------------------------------------ Queue worker

const JOB = "email_queue";
/** Seconds one worker run may spend sending (it runs after a request, so it must end well within the host's limit). */
const runSeconds = () => {
  const n = Number(process.env.MAIL_QUEUE_RUN_SECONDS);
  return Number.isFinite(n) && n >= 10 ? n : 40;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** An email stuck in "sending" this long means its run was killed mid-send. */
const STUCK_MINUTES = 15;
/** How long the queue waits after the provider says "slow down". */
const RATE_LIMIT_PAUSE_MINUTES = 30;
/** Tries per email before it's marked failed. */
const MAX_ATTEMPTS = 4;

type DrainResult = { sent: number; failed: number; stopped: null | "daily_limit" | "rate_limited" | "connection" | "login"; reason?: string; resumeAt?: string };

async function queueState() {
  const cfg = mailConfig();
  const [job, sentToday, waiting] = await Promise.all([
    JobRun.findOne({ name: JOB }).lean(),
    EmailMessage.countDocuments({ status: "sent", sentAt: { $gte: startOfDay() } }),
    EmailMessage.countDocuments({ status: { $in: ["queued", "sending"] } }),
  ]);
  const last = (job?.lastResult ?? null) as DrainResult | null;
  const pausedUntil = last?.resumeAt && new Date(last.resumeAt) > new Date() ? last.resumeAt : null;
  return {
    configured: cfg.configured,
    waiting,
    sentToday,
    dailyLimit: cfg.dailyLimit,
    delaySeconds: cfg.delaySeconds,
    lastRunAt: job?.finishedAt ?? null,
    pausedUntil,
    pauseReason: pausedUntil ? (last?.reason ?? null) : null,
    lastError: job?.lastError ?? null,
  };
}

/** Sends queued emails one by one until the time budget, the daily limit or the queue runs out. */
async function drainQueue(budgetMs: number): Promise<DrainResult> {
  const cfg = mailConfig();
  const deadline = Date.now() + budgetMs;
  const delayMs = cfg.delaySeconds * 1000;
  const result: DrainResult = { sent: 0, failed: 0, stopped: null };

  // A run killed mid-send leaves rows in "sending"; it can't be known whether they went out, so they're not resent.
  await EmailMessage.updateMany(
    { status: "sending", startedAt: { $lt: new Date(Date.now() - STUCK_MINUTES * 60_000) } },
    { status: "failed", error: "Interrupted while sending — it may have gone out; check the Sent folder before retrying." },
  );

  let remaining = cfg.dailyLimit - (await EmailMessage.countDocuments({ status: "sent", sentAt: { $gte: startOfDay() } }));
  if (remaining <= 0) {
    return { ...result, stopped: "daily_limit", reason: `Daily limit of ${cfg.dailyLimit} emails reached`, resumeAt: startOfDay(addDays(new Date(), 1)).toISOString() };
  }

  let session: MailSession | null = null;
  const brochure = { loaded: false, files: [] as NonNullable<OutgoingMail["attachments"]> };
  const fileCache = new Map<string, MailAttachment>();
  /** Reply-To per employee who queued; null once they're deactivated (their queued emails are dropped). */
  const senders = new Map<string, string | null>();
  try {
    let first = true;
    // Leave room for one send (≈ 15 s worst case) after the pause.
    while (remaining > 0 && Date.now() + (first ? 0 : delayMs) + 15_000 < deadline) {
      if (!first && delayMs) await sleep(delayMs);
      first = false;
      const msg = await EmailMessage.findOneAndUpdate(
        { status: "queued" },
        { $set: { status: "sending", startedAt: new Date() }, $inc: { attempts: 1 } },
        { sort: { createdAt: 1, _id: 1 }, new: true },
      );
      if (!msg) break;

      // Things may have changed since it was queued: don't email a deleted lead, or on behalf of someone who left.
      const creator = String(msg.createdBy);
      if (!senders.has(creator)) {
        const u = await User.findById(creator).select("email isActive").lean();
        senders.set(creator, u?.isActive ? u.email : null);
      }
      const dropReason = senders.get(creator) === null
        ? "Cancelled — the employee who queued it is no longer active"
        : !(await Lead.exists({ _id: msg.lead, isDeleted: false }))
          ? "Cancelled — the lead was deleted"
          : null;
      if (dropReason) {
        await EmailMessage.updateOne({ _id: msg._id }, { status: "cancelled", error: dropReason });
        first = true; // nothing went out, so no pause is needed before the next one
        continue;
      }

      try {
        session ??= new MailSession();
        if (msg.attachBrochure && !brochure.loaded) {
          brochure.files = await loadBrochure();
          brochure.loaded = true;
        }
        const sent = await session.send({
          to: msg.to,
          toName: msg.toName ?? undefined,
          subject: msg.subject,
          text: msg.body,
          replyTo: senders.get(creator) || undefined,
          attachments: [...(msg.attachBrochure ? brochure.files : []), ...(await loadAttachments(msg.attachments ?? [], fileCache))],
        });
        await EmailMessage.updateOne({ _id: msg._id }, { status: "sent", sentAt: new Date(), error: null, messageId: sent.messageId, savedToSent: sent.savedToSent });
        await noteOnTimeline(msg).catch((e) => console.error("[mail] timeline note failed", e));
        result.sent++;
        remaining--;
      } catch (e) {
        const raw = (e as { response?: string; message?: string }).response ?? (e as Error).message ?? "";
        const code = (e as { code?: string }).code;
        const message = mailErrorMessage(e);
        const requeue = () => EmailMessage.updateOne({ _id: msg._id }, { status: "queued", error: message });
        // An email that keeps hitting the same refusal is given up on, so it can't block the queue forever.
        if (msg.attempts >= MAX_ATTEMPTS) {
          await EmailMessage.updateOne({ _id: msg._id }, { status: "failed", error: message });
          result.failed++;
          continue;
        }
        if (isRateLimitError(raw)) {
          await requeue();
          return { ...result, stopped: "rate_limited", reason: message, resumeAt: new Date(Date.now() + RATE_LIMIT_PAUSE_MINUTES * 60_000).toISOString() };
        }
        if (code === "EAUTH") {
          await requeue();
          return { ...result, stopped: "login", reason: message, resumeAt: new Date(Date.now() + 10 * 60_000).toISOString() };
        }
        if (code === "ETIMEDOUT" || code === "ECONNECTION" || code === "ESOCKET") {
          await requeue();
          return { ...result, stopped: "connection", reason: message, resumeAt: new Date(Date.now() + 2 * 60_000).toISOString() };
        }
        // This address / message was refused: record it and carry on with the rest.
        await EmailMessage.updateOne({ _id: msg._id }, { status: "failed", error: message });
        result.failed++;
      }
    }
  } finally {
    await session?.close();
  }
  if (remaining <= 0) return { ...result, stopped: "daily_limit", reason: `Daily limit of ${cfg.dailyLimit} emails reached`, resumeAt: startOfDay(addDays(new Date(), 1)).toISOString() };
  return result;
}

/**
 * Runs the queue worker if there is work and nobody else is running it. The JobRun row is the lock
 * (and its nextRunAt the pause after a provider refusal or the daily limit), so parallel requests,
 * servers and triggers never send at the same time.
 */
export async function runEmailQueue(trigger: "poll" | "cron" | "internal") {
  if (!mailConfig().configured || !(await EmailMessage.exists({ status: "queued" }))) return { ran: false as const, reason: "nothing_to_send" };
  const budget = runSeconds() * 1000;
  const outcome = await runJob(JOB, () => drainQueue(budget), { trigger, everyMinutes: (budget + 60_000) / 60_000 });
  if (outcome.ran) {
    const r = "result" in outcome ? outcome.result : null;
    // Release the lock: right away (after the usual pause) or when the provider/daily limit allows again.
    const next = r?.resumeAt ? new Date(r.resumeAt) : new Date(Date.now() + mailConfig().delaySeconds * 1000);
    await JobRun.updateOne({ name: JOB }, { $set: { nextRunAt: next } });
  }
  return outcome;
}

/** Called after ordinary requests (notification bell, the bulk email page); a per-instance throttle keeps it cheap. */
let nextCheck = 0;
let nextCleanup = 0;
export async function pollEmailQueue() {
  if (Date.now() < nextCheck) return;
  nextCheck = Date.now() + 5_000;
  if (Date.now() >= nextCleanup) {
    nextCleanup = Date.now() + 60 * 60_000;
    await cleanupAttachments().catch((e) => console.error("[mail] attachment cleanup failed", e));
  }
  await runEmailQueue("poll");
}

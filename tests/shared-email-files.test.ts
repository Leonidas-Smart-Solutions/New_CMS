import { Types } from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { failure, file, form, makeUser, query } from "./support/helpers";

const db = vi.hoisted(() => ({
  StoredFile: { find: vi.fn(), findOne: vi.fn(), findById: vi.fn(), findOneAndUpdate: vi.fn(), updateOne: vi.fn(), create: vi.fn(), countDocuments: vi.fn(), aggregate: vi.fn() },
  EmailMessage: { create: vi.fn(), updateOne: vi.fn(), countDocuments: vi.fn() },
  JobRun: {},
  Lead: {},
  User: {},
}));
const storage = vi.hoisted(() => ({ putFile: vi.fn(), getFile: vi.fn(), deleteFile: vi.fn() }));
const mail = vi.hoisted(() => ({ send: vi.fn(), close: vi.fn() }));
const side = vi.hoisted(() => ({ audit: vi.fn(), findLead: vi.fn() }));
vi.mock("@/models", () => db);
vi.mock("@/lib/storage", () => storage);
vi.mock("@/lib/mailer", () => ({
  MailSession: class {
    send = mail.send;
    close = mail.close;
  },
  mailConfig: () => ({ configured: true, dailyLimit: 200 }),
  isRateLimitError: () => false,
  mailErrorMessage: (e: Error) => e.message,
}));
vi.mock("@/services/audit.service", () => ({ audit: side.audit }));
vi.mock("@/services/activity.service", () => ({ logActivity: vi.fn() }));
vi.mock("@/services/email-template.service", () => ({ getEmailTemplate: vi.fn(), renderEmail: vi.fn(), loadSender: async () => ({ name: "Bdr", email: "bdr@example.com" }) }));
vi.mock("@/services/jobs.service", () => ({ runJob: vi.fn() }));
vi.mock("@/services/lead-access", () => ({ findLead: side.findLead }));
vi.mock("@/services/lead.service", () => ({ listFilter: vi.fn() }));
vi.mock("@/services/scope", () => ({ scopeFor: vi.fn() }));

const svc = await import("@/services/email-send.service");

const manager = () => makeUser({ name: "Mona Manager", role: "manager", permissions: ["leads.view", "leads.edit", "leads.sendEmail", "emailFiles.manage"] });
const bdr = () => makeUser({ name: "Bharat BDR", permissions: ["leads.view", "leads.edit", "leads.sendEmail"] });
const brochure = { _id: new Types.ObjectId(), key: "library:x", title: "Company brochure", filename: "brochure.pdf", contentType: "application/pdf", size: 500_000, isDefault: true, storageId: "crm/email/library/x.pdf", createdBy: { name: "Mona" }, updatedAt: new Date() };

beforeEach(() => {
  vi.clearAllMocks();
  db.StoredFile.findOne.mockReturnValue(query(null)); // no legacy brochure
  db.StoredFile.find.mockReturnValue(query([brochure]));
  db.StoredFile.countDocuments.mockResolvedValue(0);
  db.StoredFile.create.mockResolvedValue({});
  storage.putFile.mockResolvedValue("crm/email/library/new.pdf");
  storage.getFile.mockResolvedValue(Buffer.from("%PDF"));
});

describe("shared email files library", () => {
  it("lists shared files with default ones first", async () => {
    const [row] = await svc.listSharedFiles();
    expect(db.StoredFile.find).toHaveBeenCalledWith({ library: true });
    expect(row).toMatchObject({ id: String(brochure._id), title: "Company brochure", isDefault: true, uploadedBy: "Mona" });
  });

  it("moves the old single brochure into the library, ticked by default", async () => {
    const legacy = { _id: new Types.ObjectId() };
    db.StoredFile.findOne.mockReturnValue(query(legacy));
    await svc.listSharedFiles();
    expect(db.StoredFile.updateOne).toHaveBeenCalledWith(
      { _id: legacy._id, key: "email_brochure" },
      { $set: expect.objectContaining({ key: `library:${legacy._id.toHexString()}`, library: true, isDefault: true, title: "Brochure" }) },
    );
  });

  it("adding a file stores it under email/library and marks it as shared", async () => {
    const actor = manager();
    await svc.addSharedFile(actor, form({ file: file("Price_List.xlsx"), title: "Price list 2027" }));
    expect(storage.putFile).toHaveBeenCalledWith("email/library", "Price_List.xlsx", expect.any(Buffer));
    expect(db.StoredFile.create).toHaveBeenCalledWith(expect.objectContaining({ library: true, title: "Price list 2027", isDefault: false, createdBy: actor._id, storageId: "crm/email/library/new.pdf" }));
    expect(side.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "create", entityCode: "email_files" }));
  });

  it("names the file after the upload when no name is given", async () => {
    await svc.addSharedFile(manager(), form({ file: file("brochure.pdf") }));
    expect(db.StoredFile.create).toHaveBeenCalledWith(expect.objectContaining({ title: "brochure" }));
  });

  it("refuses types that can't be attached and files over 10 MB", async () => {
    expect((await failure(svc.addSharedFile(manager(), form({ file: file("run.exe") })))).status).toBe(400);
    expect((await failure(svc.addSharedFile(manager(), form({ file: file("big.pdf", 10 * 1024 * 1024 + 1) })))).message).toMatch(/10 MB/);
    expect(storage.putFile).not.toHaveBeenCalled();
  });

  it("holds at most 30 files", async () => {
    db.StoredFile.countDocuments.mockResolvedValue(30);
    expect((await failure(svc.addSharedFile(manager(), form({ file: file("a.pdf") })))).message).toMatch(/up to 30 files/);
  });

  it("cleans up the stored file if saving the record fails", async () => {
    db.StoredFile.create.mockRejectedValueOnce(new Error("db down"));
    await expect(svc.addSharedFile(manager(), form({ file: file("a.pdf") }))).rejects.toThrow("db down");
    expect(storage.deleteFile).toHaveBeenCalledWith("crm/email/library/new.pdf");
  });

  it("renames a file and sets it as default", async () => {
    db.StoredFile.findOneAndUpdate.mockReturnValue(query({ title: "Old", isDefault: false }));
    await svc.updateSharedFile(manager(), String(brochure._id), { title: "New name", isDefault: true });
    expect(db.StoredFile.findOneAndUpdate).toHaveBeenCalledWith({ _id: String(brochure._id), library: true }, { $set: { title: "New name", isDefault: true } });
  });

  it("won't rename to an empty name", async () => {
    expect((await failure(svc.updateSharedFile(manager(), String(brochure._id), { title: "  " }))).status).toBe(400);
  });

  it("removing hides the file now and leaves deletion to the cleanup (queued emails still need it)", async () => {
    db.StoredFile.findOneAndUpdate.mockReturnValue(query({ title: "Company brochure", filename: "brochure.pdf" }));
    await svc.removeSharedFile(manager(), String(brochure._id));
    expect(db.StoredFile.findOneAndUpdate).toHaveBeenCalledWith({ _id: String(brochure._id), library: true }, { $set: { library: false, isDefault: false, temporary: true } });
    expect(storage.deleteFile).not.toHaveBeenCalled();
  });

  it("unknown files are a 404", async () => {
    db.StoredFile.findOneAndUpdate.mockReturnValue(query(null));
    expect((await failure(svc.removeSharedFile(manager(), String(new Types.ObjectId())))).status).toBe(404);
    expect((await failure(svc.removeSharedFile(manager(), "bad"))).status).toBe(404);
  });
});

describe("attachments on a sent email", () => {
  const lead = { _id: new Types.ObjectId(), email: "priya@example.com", contactPerson: "Priya" };
  const body = (attachmentIds: string[]) => ({ subject: "Hello there", body: "A message that is long enough to send.", attachmentIds });

  beforeEach(() => {
    side.findLead.mockResolvedValue(lead);
    db.EmailMessage.countDocuments.mockResolvedValue(0);
    db.EmailMessage.create.mockImplementation(async (doc: object) => ({ _id: new Types.ObjectId(), ...doc }));
    db.EmailMessage.updateOne.mockResolvedValue({});
    mail.send.mockResolvedValue({ messageId: "m1", savedToSent: true });
    // The timeline note after sending isn't what these tests are about.
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("a BDR can attach a shared file; it's sent with the email", async () => {
    db.StoredFile.find
      .mockReturnValueOnce(query([{ _id: brochure._id, size: brochure.size }])) // claim check
      .mockReturnValueOnce(query([brochure])); // load bytes
    await svc.sendLeadEmail(bdr(), String(lead._id), body([String(brochure._id)]));
    const user = db.StoredFile.find.mock.calls[0][0];
    expect(user.$or).toEqual([{ library: true }, { temporary: true, createdBy: expect.any(Types.ObjectId) }]);
    expect(storage.getFile).toHaveBeenCalledWith(brochure.storageId);
    expect(mail.send).toHaveBeenCalledWith(expect.objectContaining({ to: lead.email, attachments: [{ filename: "brochure.pdf", content: Buffer.from("%PDF"), contentType: "application/pdf" }] }));
  });

  it("someone else's personal upload (or a removed shared file) can't be attached", async () => {
    db.StoredFile.find.mockReturnValueOnce(query([])); // nothing matches the user's allowed files
    const result = await failure(svc.sendLeadEmail(bdr(), String(lead._id), body([String(new Types.ObjectId())])));
    expect(result.message).toMatch(/no longer available/);
    expect(mail.send).not.toHaveBeenCalled();
  });

  it("refuses more than 15 MB of attachments in total", async () => {
    const ids = [new Types.ObjectId(), new Types.ObjectId()];
    db.StoredFile.find.mockReturnValueOnce(query(ids.map((_id) => ({ _id, size: 8 * 1024 * 1024 }))));
    expect((await failure(svc.sendLeadEmail(bdr(), String(lead._id), body(ids.map(String))))).message).toMatch(/15 MB/);
  });

  it("refuses more than 8 files", async () => {
    const ids = Array.from({ length: 9 }, () => String(new Types.ObjectId()));
    expect((await failure(svc.sendLeadEmail(bdr(), String(lead._id), body(ids)))).message).toMatch(/at most 8/);
  });
});

describe("personal attachments", () => {
  it("the daily upload allowance only counts the person's own attachments", async () => {
    db.StoredFile.aggregate.mockResolvedValue([]);
    storage.putFile.mockResolvedValue("crm/email/attachments/a.pdf");
    const user = bdr();
    await svc.uploadAttachment(user, file("quote.pdf"));
    const match = db.StoredFile.aggregate.mock.calls[0][0][0].$match;
    expect(match).toMatchObject({ temporary: true, createdBy: user._id });
    expect(match.key).toEqual(/^attachment:/);
    expect(storage.putFile).toHaveBeenCalledWith("email/attachments", "quote.pdf", expect.any(Buffer));
  });

  it("stops after 50 uploads a day", async () => {
    db.StoredFile.aggregate.mockResolvedValue([{ n: 50, bytes: 1 }]);
    expect((await failure(svc.uploadAttachment(bdr(), file("quote.pdf")))).status).toBe(429);
  });
});

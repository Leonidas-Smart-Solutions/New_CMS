import { Types } from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { failure, file, form, makeUser, query } from "./support/helpers";

const db = vi.hoisted(() => ({
  CompanyDocument: { find: vi.fn(), findOne: vi.fn(), create: vi.fn(), countDocuments: vi.fn(), deleteOne: vi.fn() },
  User: { find: vi.fn(), findById: vi.fn() },
  EmployeeDocument: {},
}));
const storage = vi.hoisted(() => ({ putFile: vi.fn(), deleteFile: vi.fn(), signedUrl: vi.fn() }));
const side = vi.hoisted(() => ({ audit: vi.fn(), notify: vi.fn() }));
vi.mock("@/models", () => db);
vi.mock("@/lib/storage", () => storage);
vi.mock("@/services/audit.service", () => ({ audit: side.audit }));
vi.mock("@/services/notification.service", () => ({ notify: side.notify }));
vi.mock("@/services/role.service", () => ({ getRole: vi.fn() }));

const { listCompanyDocuments, uploadCompanyDocument, deleteCompanyDocument, companyDocumentLink } = await import("@/services/company-document.service");

const employee = () => makeUser({ calendar: "international", markets: ["international"], workMarket: "international" });
const hr = (markets: ("domestic" | "international")[] = ["domestic"]) =>
  makeUser({ name: "Asha HR", role: "hr", permissions: ["employees.view", "companyDocs.manage"], markets, calendar: markets[0] });
const valid = (extra: Record<string, string | File> = {}) => form({ file: file("Leave Policy.pdf"), category: "policy", title: "Leave policy 2027", audience: "all", ...extra });

beforeEach(() => {
  vi.clearAllMocks();
  db.CompanyDocument.countDocuments.mockResolvedValue(0);
  db.CompanyDocument.create.mockImplementation(async (doc: object) => ({ _id: new Types.ObjectId(), ...doc }));
  storage.putFile.mockResolvedValue("crm/company-documents/abc_Leave_Policy.pdf");
  storage.signedUrl.mockReturnValue("https://signed.example/file");
  side.notify.mockResolvedValue(undefined);
});

describe("who sees which company documents", () => {
  it("an employee sees documents for everyone and for their own team only", async () => {
    db.CompanyDocument.find.mockReturnValue(query([]));
    await listCompanyDocuments(employee());
    expect(db.CompanyDocument.find).toHaveBeenCalledWith({ audience: { $in: ["all", "international"] } });
  });

  it("HR sees everything within the markets they work on", async () => {
    db.CompanyDocument.find.mockReturnValue(query([]));
    await listCompanyDocuments(hr(["domestic", "international"]));
    expect(db.CompanyDocument.find).toHaveBeenCalledWith({ audience: { $in: ["all", "domestic", "international"] } });
  });

  it("lists rows with the uploader's name", async () => {
    const createdAt = new Date("2026-12-01T10:00:00Z");
    db.CompanyDocument.find.mockReturnValue(
      query([{ _id: "d1", category: "policy", title: "Leave policy", audience: "all", filename: "leave.pdf", size: 10, uploadedBy: { name: "Asha HR" }, createdAt }]),
    );
    const [row] = await listCompanyDocuments(employee());
    expect(row).toMatchObject({ _id: "d1", title: "Leave policy", description: "", uploadedBy: "Asha HR", createdAt: createdAt.toISOString() });
  });
});

describe("uploading a company document", () => {
  it("is refused without the 'manage company documents' permission", async () => {
    expect((await failure(uploadCompanyDocument(employee(), valid()))).status).toBe(403);
    expect(storage.putFile).not.toHaveBeenCalled();
  });

  it.each([
    ["no document type", { category: "" }, /document type/],
    ["an unknown document type", { category: "salary_sheet" }, /document type/],
    ["no title", { title: "  " }, /title/],
    ["a file type that isn't allowed", { file: file("setup.exe") }, /PDF, image/],
    ["a file over 10 MB", { file: file("big.pdf", 10 * 1024 * 1024 + 1) }, /10 MB/],
    ["no file", { file: "" }, /Choose a file/],
  ])("rejects %s", async (_, extra, message) => {
    const result = await failure(uploadCompanyDocument(hr(), valid(extra as Record<string, string | File>)));
    expect(result.status).toBe(400);
    expect(result.message).toMatch(message);
    expect(storage.putFile).not.toHaveBeenCalled();
  });

  it("HR can't share with a market they don't work on", async () => {
    const result = await failure(uploadCompanyDocument(hr(["domestic"]), valid({ audience: "international" })));
    expect(result.status).toBe(403);
  });

  it("stores the file privately and records who uploaded it", async () => {
    const actor = hr();
    const out = await uploadCompanyDocument(actor, valid({ description: "Applies from January" }));
    expect(out._id).toBeTruthy();
    expect(storage.putFile).toHaveBeenCalledWith("company-documents", "Leave Policy.pdf", expect.any(Buffer));
    expect(db.CompanyDocument.create).toHaveBeenCalledWith(
      expect.objectContaining({ category: "policy", title: "Leave policy 2027", description: "Applies from January", audience: "all", contentType: "application/pdf", uploadedBy: actor._id }),
    );
    expect(side.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "create", entity: "company_document", entityCode: "Leave policy 2027" }));
  });

  it("removes the stored file again if saving the record fails", async () => {
    db.CompanyDocument.create.mockRejectedValueOnce(new Error("db down"));
    await expect(uploadCompanyDocument(hr(), valid())).rejects.toThrow("db down");
    expect(storage.deleteFile).toHaveBeenCalledWith("crm/company-documents/abc_Leave_Policy.pdf");
  });

  it("notifies only active employees of that team, never the uploader", async () => {
    const actor = hr(["domestic", "international"]);
    const dom = { _id: new Types.ObjectId(), workMarket: "domestic" };
    const intl = { _id: new Types.ObjectId(), workMarket: "international" };
    const bothOnIntl = { _id: new Types.ObjectId(), workMarket: "both", calendar: "international" };
    db.User.find.mockReturnValue(query([dom, intl, bothOnIntl]));
    await uploadCompanyDocument(actor, valid({ audience: "international", notify: "1" }));
    expect(db.User.find).toHaveBeenCalledWith({ isActive: true, _id: { $ne: actor._id } });
    expect(side.notify).toHaveBeenCalledWith([String(intl._id), String(bothOnIntl._id)], expect.objectContaining({ type: "company_document", link: "/documents" }));
  });

  it("doesn't notify anyone when 'notify' is unticked", async () => {
    await uploadCompanyDocument(hr(), valid({ notify: "0" }));
    expect(side.notify).not.toHaveBeenCalled();
  });

  it("stops at the library limit", async () => {
    db.CompanyDocument.countDocuments.mockResolvedValue(500);
    expect((await failure(uploadCompanyDocument(hr(), valid()))).message).toMatch(/remove old ones/);
  });
});

describe("removing and opening company documents", () => {
  const doc = { _id: new Types.ObjectId(), title: "Leave policy", category: "policy", filename: "leave.pdf", storageId: "crm/company-documents/x.pdf", audience: "all" };

  it("HR removes the record and the stored file, and it's audited", async () => {
    db.CompanyDocument.findOne.mockReturnValue(query(doc));
    await deleteCompanyDocument(hr(), String(doc._id));
    expect(db.CompanyDocument.deleteOne).toHaveBeenCalledWith({ _id: doc._id });
    expect(storage.deleteFile).toHaveBeenCalledWith(doc.storageId);
    expect(side.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "delete", entity: "company_document" }));
  });

  it("employees can't remove documents", async () => {
    expect((await failure(deleteCompanyDocument(employee(), String(doc._id)))).status).toBe(403);
  });

  it("a document for another team looks like it doesn't exist", async () => {
    db.CompanyDocument.findOne.mockReturnValue(query(null));
    expect((await failure(companyDocumentLink(employee(), String(doc._id), false))).status).toBe(404);
    expect(db.CompanyDocument.findOne).toHaveBeenCalledWith({ _id: String(doc._id), audience: { $in: ["all", "international"] } });
  });

  it("rejects ids that aren't valid", async () => {
    expect((await failure(companyDocumentLink(employee(), "not-an-id", false))).status).toBe(404);
  });

  it("gives a 5-minute link to a document the employee can see", async () => {
    db.CompanyDocument.findOne.mockReturnValue(query(doc));
    await expect(companyDocumentLink(employee(), String(doc._id), true)).resolves.toBe("https://signed.example/file");
    expect(storage.signedUrl).toHaveBeenCalledWith(doc.storageId, { download: true, seconds: 300, filename: doc.filename });
  });
});

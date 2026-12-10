import { Types } from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { failure, file, form, makeUser, query } from "./support/helpers";

const db = vi.hoisted(() => ({
  EmployeeDocument: { find: vi.fn(), findOne: vi.fn(), findOneAndDelete: vi.fn(), create: vi.fn() },
  User: { findById: vi.fn() },
}));
const storage = vi.hoisted(() => ({ putFile: vi.fn(), deleteFile: vi.fn(), signedUrl: vi.fn() }));
const side = vi.hoisted(() => ({ audit: vi.fn(), notify: vi.fn(), getRole: vi.fn() }));
vi.mock("@/models", () => db);
vi.mock("@/lib/storage", () => storage);
vi.mock("@/services/audit.service", () => ({ audit: side.audit }));
vi.mock("@/services/notification.service", () => ({ notify: side.notify }));
vi.mock("@/services/role.service", () => ({ getRole: side.getRole }));

const { checkDocumentFile, listDocuments, uploadDocument, deleteDocument, documentLink } = await import("@/services/employee-document.service");

const team = new Types.ObjectId();
const otherTeam = new Types.ObjectId();
const HR_PERMS = ["employees.view", "documents.view", "documents.manage"];
const hr = (extra: Parameters<typeof makeUser>[0] = {}) => makeUser({ name: "Asha HR", role: "hr", permissions: HR_PERMS, scope: "all", team, ...extra });
/** The employee whose documents are being looked at. */
const target = (extra: Record<string, unknown> = {}) => ({ _id: new Types.ObjectId(), name: "Ravi", employeeCode: "EMP001", role: "bdr", team, workMarket: "domestic", ...extra });
const withTarget = (t: object | null) => db.User.findById.mockReturnValue(query(t));

beforeEach(() => {
  vi.clearAllMocks();
  db.EmployeeDocument.find.mockReturnValue(query([]));
  db.EmployeeDocument.create.mockImplementation(async (doc: object) => ({ _id: new Types.ObjectId(), ...doc }));
  side.getRole.mockResolvedValue({ key: "bdr", name: "BDR", permissions: ["leads.view"] });
  side.notify.mockResolvedValue(undefined);
  storage.putFile.mockResolvedValue("crm/employee-documents/x/abc_pan.pdf");
  storage.signedUrl.mockReturnValue("https://signed.example/doc");
});

describe("checking uploaded files", () => {
  it("accepts PDFs, images, Word and Excel and cleans the file name", () => {
    expect(checkDocumentFile(file('my:pan*card?.pdf'))).toMatchObject({ filename: "my_pan_card_.pdf", contentType: "application/pdf" });
    for (const name of ["a.png", "a.jpg", "a.jpeg", "a.webp", "a.doc", "a.docx", "a.xls", "a.xlsx"]) expect(() => checkDocumentFile(file(name))).not.toThrow();
  });

  it("rejects other types, empty files, missing files and files over 10 MB", () => {
    expect(() => checkDocumentFile(file("virus.exe"))).toThrow(/PDF, image/);
    expect(() => checkDocumentFile(file("page.html"))).toThrow(/PDF, image/);
    expect(() => checkDocumentFile(file("empty.pdf", 0))).toThrow(/Choose a file/);
    expect(() => checkDocumentFile(null)).toThrow(/Choose a file/);
    expect(() => checkDocumentFile(file("big.pdf", 10 * 1024 * 1024 + 1))).toThrow(/10 MB/);
  });
});

describe("who can see an employee's documents", () => {
  it("everyone can see their own documents, even without any permission", async () => {
    const me = makeUser();
    withTarget(target({ _id: me._id }));
    await expect(listDocuments(me, me.id)).resolves.toEqual([]);
  });

  it("someone without 'see employees' documents' can't see a colleague's", async () => {
    withTarget(target());
    expect((await failure(listDocuments(makeUser({ team }), String(new Types.ObjectId())))).status).toBe(403);
  });

  it("HR with team scope can't see another team's employee (it looks like they don't exist)", async () => {
    withTarget(target({ team: otherTeam }));
    expect((await failure(listDocuments(hr({ scope: "team" }), String(new Types.ObjectId())))).status).toBe(404);
  });

  it("HR can't see an employee of a market they don't work on", async () => {
    withTarget(target({ workMarket: "international" }));
    expect((await failure(listDocuments(hr({ markets: ["domestic"], calendar: "domestic" }), String(new Types.ObjectId())))).status).toBe(404);
  });

  it("HR can't see the documents of someone with admin powers HR doesn't have", async () => {
    withTarget(target({ role: "admin" }));
    side.getRole.mockResolvedValue({ key: "admin", name: "Admin", permissions: ["settings.manage", "roles.manage"] });
    expect((await failure(listDocuments(hr(), String(new Types.ObjectId())))).status).toBe(403);
  });

  it("an unknown or invalid employee id is a 404", async () => {
    expect((await failure(listDocuments(hr(), "nope"))).status).toBe(404);
    withTarget(null);
    expect((await failure(listDocuments(hr(), String(new Types.ObjectId())))).status).toBe(404);
  });
});

describe("uploading and deleting employee documents", () => {
  const upload = (extra: Record<string, string | File> = {}) => form({ file: file("pan.pdf"), category: "pan", title: "PAN card", ...extra });

  it("HR uploads into the employee's folder, it's audited and the employee is notified", async () => {
    const t = target();
    withTarget(t);
    await uploadDocument(hr(), String(t._id), upload());
    expect(storage.putFile).toHaveBeenCalledWith(`employee-documents/${String(t._id)}`, "pan.pdf", expect.any(Buffer));
    expect(side.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "create", entity: "user", entityCode: "EMP001" }));
    expect(side.notify).toHaveBeenCalledWith([String(t._id)], expect.objectContaining({ type: "document_added", link: "/profile" }));
  });

  it("requires a valid document type", async () => {
    withTarget(target());
    expect((await failure(uploadDocument(hr(), String(new Types.ObjectId()), upload({ category: "selfie" })))).status).toBe(400);
  });

  it("HR who only works on one market can't change documents of someone on both markets", async () => {
    withTarget(target({ workMarket: "both", calendar: "domestic" }));
    const result = await failure(uploadDocument(hr({ markets: ["domestic"] }), String(new Types.ObjectId()), upload()));
    expect(result.status).toBe(403);
    expect(result.message).toMatch(/both markets/);
  });

  it("people can't upload to their own profile without 'edit self'", async () => {
    const me = hr();
    withTarget(target({ _id: me._id }));
    expect((await failure(uploadDocument(me, me.id, upload()))).status).toBe(403);
  });

  it("deleting removes the stored file and is audited", async () => {
    const t = target();
    withTarget(t);
    db.EmployeeDocument.findOneAndDelete.mockReturnValue(query({ category: "pan", filename: "pan.pdf", storageId: "crm/x.pdf" }));
    await deleteDocument(hr(), String(t._id), String(new Types.ObjectId()));
    expect(storage.deleteFile).toHaveBeenCalledWith("crm/x.pdf");
    expect(side.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "delete" }));
  });

  it("opening a document gives a 5-minute link and is written to the audit log", async () => {
    const me = makeUser();
    withTarget(target({ _id: me._id }));
    db.EmployeeDocument.findOne.mockReturnValue(query({ storageId: "crm/x.pdf", filename: "pan.pdf", category: "pan" }));
    await expect(documentLink(me, me.id, String(new Types.ObjectId()), false)).resolves.toBe("https://signed.example/doc");
    expect(storage.signedUrl).toHaveBeenCalledWith("crm/x.pdf", { download: false, seconds: 300, filename: "pan.pdf" });
    expect(side.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "export" }));
  });
});

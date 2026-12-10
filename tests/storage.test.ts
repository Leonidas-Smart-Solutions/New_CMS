import { beforeEach, describe, expect, it, vi } from "vitest";

const cloud = vi.hoisted(() => ({
  config: vi.fn(),
  upload_stream: vi.fn(),
  destroy: vi.fn(),
  sign_request: vi.fn((params: Record<string, unknown>) => ({ ...params, signature: "sig", api_key: "key" })),
  api_url: vi.fn(() => "https://api.cloudinary.com/v1_1/demo/raw/download"),
}));
vi.mock("cloudinary", () => ({
  v2: { config: cloud.config, uploader: { upload_stream: cloud.upload_stream, destroy: cloud.destroy }, utils: { sign_request: cloud.sign_request, api_url: cloud.api_url } },
}));

/** Fresh module each time: storage.ts caches whether Cloudinary is configured. */
async function load(env: Record<string, string | undefined>) {
  vi.resetModules();
  for (const k of ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET", "CLOUDINARY_URL", "CLOUDINARY_FOLDER"]) delete process.env[k];
  Object.assign(process.env, env);
  return import("@/lib/storage");
}
const configured = { CLOUDINARY_CLOUD_NAME: "demo", CLOUDINARY_API_KEY: "key", CLOUDINARY_API_SECRET: "secret" };

beforeEach(() => {
  vi.clearAllMocks();
  cloud.upload_stream.mockImplementation((options: { public_id: string }, done: (e: unknown, r: unknown) => void) => ({
    end: () => done(null, { public_id: options.public_id }),
  }));
});

describe("storage (Cloudinary)", () => {
  it("refuses uploads with a clear message when Cloudinary isn't configured", async () => {
    const storage = await load({});
    expect(storage.storageConfigured()).toBe(false);
    await expect(storage.putFile("x", "a.pdf", Buffer.from("x"))).rejects.toThrow(/isn't set up/);
  });

  it("uploads privately, into a Media Library folder, with an unguessable id", async () => {
    const storage = await load({ ...configured, CLOUDINARY_FOLDER: "uat-crm" });
    const id = await storage.putFile("email/library", "Company Brochure (v2).pdf", Buffer.from("pdf"));
    const options = cloud.upload_stream.mock.calls[0][0];
    expect(options).toMatchObject({ resource_type: "raw", type: "authenticated", asset_folder: "uat-crm/email/library", overwrite: false });
    expect(id).toMatch(/^uat-crm\/email\/library\/[0-9a-f]{24}_Company_Brochure_v2_.pdf$/);
  });

  it("uses the 'crm' folder when CLOUDINARY_FOLDER isn't set", async () => {
    const storage = await load(configured);
    await storage.putFile("company-documents", "a.pdf", Buffer.from("x"));
    expect(cloud.upload_stream.mock.calls[0][0].asset_folder).toBe("crm/company-documents");
  });

  it("gives out short-lived signed links (5 minutes by default)", async () => {
    const storage = await load(configured);
    const before = Math.floor(Date.now() / 1000);
    const url = new URL(storage.signedUrl("crm/x/file.pdf", { download: false }));
    expect(url.origin + url.pathname).toBe("https://api.cloudinary.com/v1_1/demo/raw/download");
    expect(url.searchParams.get("type")).toBe("authenticated");
    expect(url.searchParams.get("attachment")).toBe("false");
    expect(url.searchParams.get("signature")).toBe("sig");
    const expires = Number(url.searchParams.get("expires_at")) - before;
    expect(expires).toBeGreaterThanOrEqual(299);
    expect(expires).toBeLessThanOrEqual(301);
    expect(url.searchParams.has("target_filename")).toBe(false);
  });

  it("signs the original file name into the link, so downloads aren't called 'file'", async () => {
    const storage = await load(configured);
    const url = new URL(storage.signedUrl("crm/x/abc_pan.pdf", { filename: "PAN card.pdf" }));
    expect(url.searchParams.get("target_filename")).toBe("PAN card.pdf");
    expect(url.searchParams.get("attachment")).toBe("true");
    expect(cloud.sign_request.mock.calls[0][0]).toMatchObject({ target_filename: "PAN card.pdf", public_id: "crm/x/abc_pan.pdf" });
  });

  it("deleting a file never throws (best effort)", async () => {
    const storage = await load(configured);
    cloud.destroy.mockRejectedValueOnce(new Error("network"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(storage.deleteFile("crm/x/file.pdf")).resolves.toBeUndefined();
    await expect(storage.deleteFile(null)).resolves.toBeUndefined();
  });
});

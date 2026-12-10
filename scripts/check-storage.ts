/**
 * Live check of the Cloudinary setup: uploads a tiny test file, checks it is private, that signed links
 * work (with the right file name) and expire, reads it back and deletes it. Nothing is left behind.
 * Run: npm run check:storage   (uses .env.local; point it at other env files to check UAT / production)
 */
import { v2 as cloudinary } from "cloudinary";
import { deleteFile, getFile, putFile, signedUrl, storageConfigured } from "../src/lib/storage";

const ok = (label: string, pass: boolean, extra = "") => console.log(`${pass ? "PASS" : "FAIL"}  ${label}${extra ? "  — " + extra : ""}`);

(async () => {
  ok("configured", storageConfigured());
  const content = Buffer.from(`%PDF-1.4 live check ${Date.now()}`);
  const id = await putFile("_selftest", "Live Check (1).pdf", content);
  ok("upload returns id under folder", id.startsWith(`${process.env.CLOUDINARY_FOLDER || "crm"}/_selftest/`), id.replace(/[0-9a-f]{24}/, "<rand>"));

  const info = await cloudinary.api.resource(id, { resource_type: "raw", type: "authenticated" });
  ok("stored as private (authenticated)", info.type === "authenticated");
  ok("shows in Media Library folder", info.asset_folder === `${process.env.CLOUDINARY_FOLDER || "crm"}/_selftest`, info.asset_folder);

  const pub = await fetch(info.secure_url.replace("/authenticated/", "/upload/"));
  const direct = await fetch(info.secure_url);
  ok("not reachable without a signature", pub.status >= 400 && direct.status >= 400, `${pub.status}/${direct.status}`);

  const dl = await fetch(signedUrl(id, { download: true, filename: "PAN card (2026).pdf" }));
  ok("signed download link works", dl.ok && Buffer.from(await dl.arrayBuffer()).equals(content), `${dl.status} ${dl.headers.get("content-disposition") ?? ""}`);
  const view = await fetch(signedUrl(id, { download: false, filename: "PAN card (2026).pdf" }));
  ok("signed open link works", view.ok, `${view.status} ${view.headers.get("content-disposition") ?? "(inline)"} ${view.headers.get("content-type")}`);

  const expired = await fetch(signedUrl(id, { seconds: -10 }));
  ok("expired link refused", !expired.ok, String(expired.status));

  ok("getFile returns the same bytes (email attachments)", (await getFile(id)).equals(content));

  await deleteFile(id);
  const gone = await fetch(signedUrl(id));
  ok("delete removes the file", !gone.ok, String(gone.status));
})().catch((e) => {
  console.log("ERROR", e?.error?.message ?? e?.message ?? e);
  process.exit(1);
});

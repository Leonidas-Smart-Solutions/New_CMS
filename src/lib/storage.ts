import "server-only";
import { randomBytes } from "node:crypto";
import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";
import { badRequest } from "./errors";

/**
 * File storage on Cloudinary: email attachments, the email brochure and employee documents.
 *
 * Every file is uploaded as a private ("authenticated") raw asset, so nobody can open it from a
 * guessed or leaked Cloudinary link. The app reads files itself (to attach them to emails) and
 * hands users short-lived signed download links only after checking their permissions.
 *
 * Configure with CLOUDINARY_URL=cloudinary://<api_key>:<api_secret>@<cloud_name>
 * (or CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET), see .env.example.
 */

const RESOURCE = { resource_type: "raw", type: "authenticated" } as const;
/** All of the app's files live under this folder (e.g. "crm"); set CLOUDINARY_FOLDER to separate environments. */
const ROOT = () => (process.env.CLOUDINARY_FOLDER?.trim() || "crm").replace(/^\/+|\/+$/g, "");

let configured: boolean | null = null;
export function storageConfigured() {
  if (configured !== null) return configured;
  const name = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const key = process.env.CLOUDINARY_API_KEY?.trim();
  const secret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (name && key && secret) cloudinary.config({ cloud_name: name, api_key: key, api_secret: secret, secure: true });
  else if (process.env.CLOUDINARY_URL?.trim()) cloudinary.config({ secure: true }); // the SDK reads CLOUDINARY_URL itself
  configured = Boolean((name && key && secret) || process.env.CLOUDINARY_URL?.trim());
  return configured;
}

function ensure() {
  if (!storageConfigured()) throw badRequest("File storage isn't set up yet — an admin needs to add the Cloudinary settings (CLOUDINARY_URL) to the server.");
}

/** File name made safe for a storage key (the original name is kept in the database for downloads). */
const slug = (filename: string) =>
  filename
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "_")
    .replace(/_+/g, "_")
    .slice(-80) || "file";

/**
 * Uploads a file privately under `<root>/<folder>/` and returns its storage id. A random part in the
 * name means ids can't be guessed and a re-upload never overwrites another file.
 */
export async function putFile(folder: string, filename: string, data: Buffer): Promise<string> {
  ensure();
  const dir = `${ROOT()}/${folder}`;
  const publicId = `${dir}/${randomBytes(12).toString("hex")}_${slug(filename)}`;
  const result = await new Promise<UploadApiResponse>((resolve, reject) => {
    // Accounts with "dynamic folders" (the default for newer ones) take the Media Library folder from
    // asset_folder, not from the slashes in public_id; older "fixed folder" accounts ignore it.
    const options = { ...RESOURCE, public_id: publicId, asset_folder: dir, overwrite: false, use_filename: false };
    const stream = cloudinary.uploader.upload_stream(options, (error, res) =>
      error || !res ? reject(error ?? new Error("Upload failed")) : resolve(res),
    );
    stream.end(data);
  });
  return result.public_id;
}

/**
 * Short-lived signed link (default 5 minutes). `download` asks the browser to save rather than open it;
 * `filename` is the name the browser shows / saves it as (otherwise Cloudinary calls every file "file").
 * Same as the SDK's private_download_url, plus the signed target_filename it doesn't pass through.
 */
export function signedUrl(publicId: string, options: { download?: boolean; seconds?: number; filename?: string } = {}) {
  ensure();
  const now = Math.floor(Date.now() / 1000);
  const params = cloudinary.utils.sign_request(
    {
      timestamp: now,
      public_id: publicId,
      format: "",
      type: RESOURCE.type,
      attachment: options.download ?? true,
      expires_at: now + (options.seconds ?? 300),
      ...(options.filename ? { target_filename: options.filename } : {}),
    },
    {},
  );
  const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  return `${cloudinary.utils.api_url("download", { resource_type: RESOURCE.resource_type })}?${query}`;
}

/** The file's bytes (to attach it to an email). */
export async function getFile(publicId: string): Promise<Buffer> {
  const res = await fetch(signedUrl(publicId, { seconds: 120 }), { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Couldn't read a stored file (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

/** Deletes a file; best-effort (a file that's already gone is fine). */
export async function deleteFile(publicId: string | null | undefined) {
  if (!publicId || !storageConfigured()) return;
  try {
    await cloudinary.uploader.destroy(publicId, { ...RESOURCE, invalidate: true });
  } catch (e) {
    console.warn("[storage] could not delete", publicId, (e as Error).message);
  }
}

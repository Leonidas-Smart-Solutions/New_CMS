import { readForm, route } from "@/lib/api";
import { FILE_MAX_BYTES, addSharedFile, listSharedFiles } from "@/services/email-send.service";

export const maxDuration = 60;

/** GET → the shared email files everyone can attach. */
export const GET = route({ permission: "leads.sendEmail" }, async () => listSharedFiles());

/** POST multipart (file, title, isDefault) → adds a file to the library; returns the updated list. */
export const POST = route({ permission: "emailFiles.manage" }, async ({ req, user }) => addSharedFile(user, await readForm(req, FILE_MAX_BYTES)));

import { readJson, route } from "@/lib/api";
import { removeSharedFile, updateSharedFile } from "@/services/email-send.service";

type P = { id: string };

/** PATCH { title?, isDefault? } → renames it or changes whether it's ticked by default. */
export const PATCH = route<P>({ permission: "emailFiles.manage" }, async ({ req, user, params }) => updateSharedFile(user, params.id, await readJson(req)));

/** DELETE → removes it from the library. */
export const DELETE = route<P>({ permission: "emailFiles.manage" }, async ({ user, params }) => removeSharedFile(user, params.id));

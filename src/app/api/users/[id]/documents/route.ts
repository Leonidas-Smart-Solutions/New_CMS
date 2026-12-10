import { readForm, route } from "@/lib/api";
import { DOCUMENT_MAX_BYTES, listDocuments, uploadDocument } from "@/services/employee-document.service";

type P = { id: string };

/** Uploading to Cloudinary can take a moment for larger files. */
export const maxDuration = 60;

/** GET → the employee's documents (their own, or with documents.view; checked in the service). */
export const GET = route<P>({}, async ({ user, params }) => listDocuments(user, params.id));

/** POST multipart (file, category, title) → uploads a document for the employee. */
export const POST = route<P>({ permission: "documents.manage" }, async ({ req, user, params }) =>
  uploadDocument(user, params.id, await readForm(req, DOCUMENT_MAX_BYTES)),
);

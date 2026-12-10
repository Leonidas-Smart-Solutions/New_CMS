import { readForm, route } from "@/lib/api";
import { listCompanyDocuments, uploadCompanyDocument } from "@/services/company-document.service";
import { DOCUMENT_MAX_BYTES } from "@/services/employee-document.service";

/** Uploading to Cloudinary can take a moment for larger files. */
export const maxDuration = 60;

/** GET → the company documents the signed-in employee can see. */
export const GET = route({}, async ({ user }) => listCompanyDocuments(user));

/** POST multipart (file, category, title, description, audience, notify) → shares a company document. */
export const POST = route({ permission: "companyDocs.manage" }, async ({ req, user }) => uploadCompanyDocument(user, await readForm(req, DOCUMENT_MAX_BYTES)));

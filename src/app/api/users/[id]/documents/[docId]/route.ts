import { route } from "@/lib/api";
import { deleteDocument, documentLink } from "@/services/employee-document.service";

type P = { id: string; docId: string };

/** GET [?download=1] → redirects to a 5-minute signed link for the file (permission checked and audited first). */
export const GET = route<P>({}, async ({ req, user, params }) => {
  const url = await documentLink(user, params.id, params.docId, req.nextUrl.searchParams.get("download") === "1");
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
});

/** DELETE → removes the document (from Cloudinary too). */
export const DELETE = route<P>({ permission: "documents.manage" }, async ({ user, params }) => deleteDocument(user, params.id, params.docId));

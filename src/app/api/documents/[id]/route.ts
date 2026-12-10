import { route } from "@/lib/api";
import { companyDocumentLink, deleteCompanyDocument } from "@/services/company-document.service";

type P = { id: string };

/** GET [?download=1] → redirects to a 5-minute signed link for the file. */
export const GET = route<P>({}, async ({ req, user, params }) => {
  const url = await companyDocumentLink(user, params.id, req.nextUrl.searchParams.get("download") === "1");
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
});

/** DELETE → removes the document (from Cloudinary too). */
export const DELETE = route<P>({ permission: "companyDocs.manage" }, async ({ user, params }) => deleteCompanyDocument(user, params.id));

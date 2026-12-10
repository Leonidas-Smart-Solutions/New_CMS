import { COMPANY_DOCUMENT_TYPES, DOCUMENT_AUDIENCES } from "@/lib/constants";
import { createModel, createSchema, enumField, ref, type DocOf } from "./base";

/**
 * A document HR shares with the whole company or one market's team (policies, handbook, holiday
 * list, forms…). Like employee documents, the file is a private Cloudinary asset reached only through
 * a short-lived signed link (services/company-document.service.ts).
 */
const companyDocumentSchema = createSchema({
  category: enumField(COMPANY_DOCUMENT_TYPES.values),
  title: { type: String, required: true, trim: true },
  description: { type: String, trim: true },
  audience: enumField(DOCUMENT_AUDIENCES.values, { default: "all" }),
  filename: { type: String, required: true },
  contentType: { type: String, required: true },
  size: { type: Number, required: true },
  storageId: { type: String, required: true },
  uploadedBy: ref("User", true),
});
companyDocumentSchema.index({ audience: 1, createdAt: -1 });

export const CompanyDocument = createModel("CompanyDocument", companyDocumentSchema);
export type CompanyDocumentDoc = DocOf<typeof companyDocumentSchema>;

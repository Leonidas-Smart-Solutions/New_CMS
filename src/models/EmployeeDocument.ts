import { EMPLOYEE_DOCUMENT_TYPES } from "@/lib/constants";
import { createModel, createSchema, enumField, ref, type DocOf } from "./base";

/**
 * A document HR keeps for an employee (ID proof, offer letter, …). The file itself is a private
 * Cloudinary asset (lib/storage.ts); it's only reachable through a short-lived signed link handed out
 * after a permission check (services/employee-document.service.ts).
 */
const employeeDocumentSchema = createSchema({
  user: ref("User", true),
  category: enumField(EMPLOYEE_DOCUMENT_TYPES.values),
  title: { type: String, trim: true },
  filename: { type: String, required: true },
  contentType: { type: String, required: true },
  size: { type: Number, required: true },
  storageId: { type: String, required: true },
  uploadedBy: ref("User", true),
});
employeeDocumentSchema.index({ user: 1, createdAt: -1 });

export const EmployeeDocument = createModel("EmployeeDocument", employeeDocumentSchema);
export type EmployeeDocumentDoc = DocOf<typeof employeeDocumentSchema>;

import { createModel, createSchema, ref } from "./base";

const importJobSchema = createSchema({
  fileName: { type: String, required: true },
  uploadedBy: ref("User", true),
  totalRows: { type: Number, default: 0 },
  inserted: { type: Number, default: 0 },
  duplicates: { type: Number, default: 0 },
  failed: { type: Number, default: 0 },
  rowErrors: { type: [{ _id: false, row: Number, message: String }], default: [] },
  status: { type: String, enum: ["processing", "completed", "failed"], default: "processing" },
});

export const ImportJob = createModel("ImportJob", importJobSchema);

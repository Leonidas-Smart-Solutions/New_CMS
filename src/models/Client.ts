import { CLIENT_STATUSES, MARKETS } from "@/lib/constants";
import { createModel, createSchema, enumField, ref, type DocOf } from "./base";

const clientSchema = createSchema({
  clientCode: { type: String, required: true, unique: true },
  lead: { ...ref("Lead", true), unique: true },
  companyName: { type: String, required: true, trim: true },
  contactPerson: { type: String, required: true, trim: true },
  email: { type: String, lowercase: true, trim: true },
  phone: { type: String, required: true },
  industry: String,
  address: String,
  services: { type: [String], default: [] },
  agreementStartDate: Date,
  contractValue: Number,
  /** Domestic or international (see MARKETS); copied from the lead. */
  market: enumField(MARKETS.values, { default: "domestic" }),
  status: enumField(CLIENT_STATUSES.values, { default: "active" }),
  accountManager: ref("User", true),
  remarks: String,
  createdBy: ref("User", true),
});
clientSchema.index({ accountManager: 1, status: 1 });
clientSchema.index({ createdAt: -1 });

export const Client = createModel("Client", clientSchema);
export type ClientDoc = DocOf<typeof clientSchema>;

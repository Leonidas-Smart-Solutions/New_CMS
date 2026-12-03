import { createModel, createSchema, Schema } from "./base";

const settingSchema = createSchema({
  key: { type: String, required: true, unique: true },
  values: { type: Schema.Types.Mixed, required: true },
});

export const Setting = createModel("Setting", settingSchema);

import { createModel, createSchema, ref, type DocOf } from "./base";

const teamSchema = createSchema({
  name: { type: String, required: true, unique: true, trim: true },
  manager: ref("User"),
  description: { type: String, trim: true },
});

export const Team = createModel("Team", teamSchema);
export type TeamDoc = DocOf<typeof teamSchema>;

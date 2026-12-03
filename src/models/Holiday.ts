import { HOLIDAY_SCOPES } from "@/lib/constants";
import { createModel, createSchema, enumField, ref, type DocOf } from "./base";

/** Company holiday calendar — a paid day off for everyone (an employee who checks in is still Present). */
const holidaySchema = createSchema({
  day: { type: String, required: true, unique: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  name: { type: String, required: true, trim: true },
  /** Everyone, or only the domestic / international calendar. Missing = everyone. */
  market: enumField(HOLIDAY_SCOPES.values, { default: "all" }),
  createdBy: ref("User"),
});

export const Holiday = createModel("Holiday", holidaySchema);
export type HolidayDoc = DocOf<typeof holidaySchema>;

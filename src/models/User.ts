import { MARKETS, WORK_MARKETS } from "@/lib/constants";
import { createModel, createSchema, enumField, ref, type DocOf } from "./base";

const userSchema = createSchema({
  employeeCode: { type: String, required: true, unique: true },
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, trim: true },
  designation: { type: String, trim: true },
  passwordHash: { type: String, required: true, select: false },
  /** Key of a document in the `roles` collection. */
  role: { type: String, required: true, trim: true },
  team: ref("Team"),
  /** Domestic, international or both — which leads they see and can be given. Missing = both. */
  workMarket: enumField(WORK_MARKETS.values, { default: "both" }),
  /** Work calendar + HR team (see calendarOf). Always equals workMarket unless they work on both. */
  calendar: enumField(MARKETS.values, { required: false }),
  isActive: { type: Boolean, default: true },
  mustChangePassword: { type: Boolean, default: false },
  /** Bumped on password change/reset and deactivation: every session issued before is signed out. */
  sessionVersion: { type: Number, default: 0 },
  lastLoginAt: Date,
});
userSchema.index({ role: 1, team: 1 });
userSchema.index({ isActive: 1, name: 1 });
userSchema.index({ workMarket: 1, calendar: 1 });

export const User = createModel("User", userSchema);
export type UserDoc = DocOf<typeof userSchema>;

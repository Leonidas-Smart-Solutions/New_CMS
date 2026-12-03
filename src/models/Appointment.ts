import { APPOINTMENT_MODES, APPOINTMENT_STATUSES, MARKETS } from "@/lib/constants";
import { createModel, createSchema, enumField, ref, Schema, ObjectId, type DocOf } from "./base";

const rescheduleSchema = new Schema(
  { from: Date, to: Date, by: { type: ObjectId, ref: "User" }, at: Date, reason: String },
  { _id: false },
);

const appointmentSchema = createSchema({
  appointmentCode: { type: String, required: true, unique: true },
  lead: ref("Lead", true),
  /** Domestic or international (see MARKETS); copied from the lead. */
  market: enumField(MARKETS.values, { default: "domestic" }),
  companyName: { type: String, required: true },
  contactPerson: { type: String, required: true },
  scheduledAt: { type: Date, required: true },
  durationMins: { type: Number, default: 30 },
  assignedBdr: ref("User", true),
  bookedBy: ref("User", true),
  mode: enumField(APPOINTMENT_MODES.values),
  meetingLink: String,
  location: String,
  status: enumField(APPOINTMENT_STATUSES.values, { default: "scheduled" }),
  remarks: String,
  rescheduleHistory: { type: [rescheduleSchema], default: [] },
  /** Reminder offsets (minutes before) already sent. */
  remindersSent: { type: [Number], default: [] },
  outcomeReminderSent: { type: Boolean, default: false },
});
appointmentSchema.index({ assignedBdr: 1, scheduledAt: 1 });
appointmentSchema.index({ status: 1, scheduledAt: 1 });
appointmentSchema.index({ lead: 1 });
appointmentSchema.index({ bookedBy: 1, createdAt: -1 });
appointmentSchema.index({ scheduledAt: 1 });

export const Appointment = createModel("Appointment", appointmentSchema);
export type AppointmentDoc = DocOf<typeof appointmentSchema>;

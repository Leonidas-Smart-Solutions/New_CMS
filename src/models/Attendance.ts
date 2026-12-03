import { ATTENDANCE_STATUSES } from "@/lib/constants";
import { createModel, createSchema, enumField, ref, type DocOf } from "./base";

/** One record per employee per calendar day ("YYYY-MM-DD" in the app timezone). */
const attendanceSchema = createSchema({
  user: ref("User", true),
  day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  status: enumField(ATTENDANCE_STATUSES.values),
  checkIn: Date,
  checkOut: Date,
  /** Net minutes worked = (check-out − check-in) − breaks. */
  workedMinutes: Number,
  /** Breaks taken during the day; an open break has no `end`. */
  breaks: { type: [{ start: { type: Date, required: true }, end: Date, _id: false }], default: [] },
  breakMinutes: { type: Number, default: 0 },
  late: { type: Boolean, default: false },
  remarks: { type: String, trim: true },
  /** "self" = employee checked in; "hr" = marked or corrected by HR/Admin; "leave" = written by an approved leave. */
  source: { type: String, enum: ["self", "hr", "leave"], default: "self" },
  leave: ref("LeaveRequest"),
  markedBy: ref("User"),
});
attendanceSchema.index({ user: 1, day: 1 }, { unique: true });
attendanceSchema.index({ day: 1 });

export const Attendance = createModel("Attendance", attendanceSchema);
export type AttendanceDoc = DocOf<typeof attendanceSchema>;

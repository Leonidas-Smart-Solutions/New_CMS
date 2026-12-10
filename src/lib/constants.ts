/**
 * Single source of truth for every fixed list in the app (roles, statuses, types).
 * Models, validators, filters and badges all read from here — add a value once, it works everywhere.
 */

export type Tone = "gray" | "blue" | "green" | "amber" | "red" | "purple" | "indigo" | "teal";

type Option = { readonly value: string; readonly label: string; readonly tone?: Tone };

function defineOptions<const T extends readonly Option[]>(list: T) {
  type Value = T[number]["value"];
  const byValue = new Map<string, Option>(list.map((o) => [o.value, o]));
  return {
    list,
    values: list.map((o) => o.value) as unknown as [Value, ...Value[]],
    label: (value?: string | null) => (value ? byValue.get(value)?.label ?? value : ""),
    tone: (value?: string | null): Tone => (value ? byValue.get(value)?.tone ?? "gray" : "gray"),
  };
}

export type ValueOf<T extends { values: readonly string[] }> = T["values"][number];

/**
 * Roles are data now (the `roles` collection, managed on the Roles page) — a role is just its key.
 * The five built-in keys below are created automatically; "admin" is locked to every permission.
 */
export type Role = string;
export const ADMIN_ROLE = "admin";

/** Whose records a role sees in lists (leads, follow-ups, appointments, clients, attendance, pay). */
export const DATA_SCOPES = defineOptions([
  { value: "all", label: "Everyone", tone: "purple" },
  { value: "team", label: "Their team", tone: "indigo" },
  { value: "own", label: "Only their own", tone: "gray" },
] as const);
export type DataScope = ValueOf<typeof DATA_SCOPES>;

export const LEAD_STATUSES = defineOptions([
  { value: "new", label: "New", tone: "gray" },
  { value: "assigned", label: "Assigned", tone: "blue" },
  { value: "contacted", label: "Contacted", tone: "indigo" },
  { value: "interested", label: "Interested", tone: "teal" },
  { value: "appointment_booked", label: "Appointment Booked", tone: "purple" },
  { value: "follow_up_required", label: "Follow-up Required", tone: "amber" },
  { value: "proposal_shared", label: "Proposal Shared", tone: "blue" },
  { value: "negotiation", label: "Negotiation", tone: "amber" },
  { value: "converted", label: "Converted", tone: "green" },
  { value: "lost", label: "Lost", tone: "red" },
] as const);
export type LeadStatus = ValueOf<typeof LEAD_STATUSES>;
export const CLOSED_LEAD_STATUSES: LeadStatus[] = ["converted", "lost"];
/** Furthest a telecaller may move a lead. */
export const TELECALLER_MAX_STATUS: LeadStatus = "appointment_booked";

export const FOLLOWUP_TYPES = defineOptions([
  { value: "call", label: "Call" },
  { value: "email", label: "Email" },
  { value: "meeting", label: "Meeting" },
] as const);
export type FollowUpType = ValueOf<typeof FOLLOWUP_TYPES>;

export const FOLLOWUP_STATUSES = defineOptions([
  { value: "pending", label: "Pending", tone: "blue" },
  { value: "completed", label: "Completed", tone: "green" },
  { value: "missed", label: "Missed", tone: "red" },
  { value: "cancelled", label: "Cancelled", tone: "gray" },
] as const);
export type FollowUpStatus = ValueOf<typeof FOLLOWUP_STATUSES>;

export const APPOINTMENT_MODES = defineOptions([
  { value: "online", label: "Online" },
  { value: "offline", label: "Offline" },
] as const);

export const APPOINTMENT_STATUSES = defineOptions([
  { value: "scheduled", label: "Scheduled", tone: "blue" },
  { value: "confirmed", label: "Confirmed", tone: "green" },
  { value: "completed", label: "Completed", tone: "gray" },
  { value: "rescheduled", label: "Rescheduled", tone: "amber" },
  { value: "cancelled", label: "Cancelled", tone: "gray" },
  { value: "no_show", label: "No Show", tone: "red" },
] as const);
export type AppointmentStatus = ValueOf<typeof APPOINTMENT_STATUSES>;
export const ACTIVE_APPOINTMENT_STATUSES: AppointmentStatus[] = ["scheduled", "confirmed", "rescheduled"];
/** Meeting lengths offered when booking (minutes). */
export const APPOINTMENT_DURATIONS = [15, 30, 45, 60, 90, 120] as const;
/** How far ahead appointments can be booked. */
export const APPOINTMENT_MAX_DAYS_AHEAD = 365;
/** Upper limit for any money field (₹1,000 crore) — catches typos like an extra row of zeros. */
export const MAX_AMOUNT = 10_000_000_000;

export const CLIENT_STATUSES = defineOptions([
  { value: "active", label: "Active", tone: "green" },
  { value: "inactive", label: "Inactive", tone: "gray" },
  { value: "on_hold", label: "On Hold", tone: "amber" },
  { value: "completed", label: "Completed", tone: "blue" },
] as const);

export const ACTIVITY_TYPES = defineOptions([
  { value: "call", label: "Call", tone: "blue" },
  { value: "email", label: "Email", tone: "indigo" },
  { value: "meeting", label: "Meeting", tone: "purple" },
  { value: "appointment", label: "Appointment", tone: "purple" },
  { value: "note", label: "Note", tone: "gray" },
  { value: "status_change", label: "Status Change", tone: "amber" },
  { value: "follow_up", label: "Follow-up", tone: "teal" },
  { value: "assignment", label: "Assignment", tone: "green" },
] as const);
export type ActivityType = ValueOf<typeof ACTIVITY_TYPES>;
/** Types a user can log by hand from the timeline. */
export const LOGGABLE_ACTIVITY_TYPES: ActivityType[] = ["call", "email", "meeting", "note"];

/**
 * Domestic and international business are worked separately: every lead (and the client, follow-ups
 * and appointments made from it) belongs to one market, and each employee works in one or both.
 */
export const MARKETS = defineOptions([
  { value: "domestic", label: "Domestic", tone: "teal" },
  { value: "international", label: "International", tone: "indigo" },
] as const);
export type Market = ValueOf<typeof MARKETS>;

/** Which markets an employee works in. Accounts saved before markets existed count as "both". */
export const WORK_MARKETS = defineOptions([
  { value: "domestic", label: "Domestic", tone: "teal" },
  { value: "international", label: "International", tone: "indigo" },
  { value: "both", label: "Both", tone: "purple" },
] as const);
export type WorkMarket = ValueOf<typeof WORK_MARKETS>;
export const marketsOf = (work?: string | null): Market[] =>
  work === "domestic" || work === "international" ? [work] : ["domestic", "international"];
/**
 * Which work calendar (weekly offs, timings, holidays) and which HR team an employee falls under.
 * Single-market employees follow their market; "Both" employees pick one. Older accounts: domestic.
 */
export const calendarOf = (user: { workMarket?: string | null; calendar?: string | null }): Market =>
  user.workMarket === "domestic" || user.workMarket === "international"
    ? user.workMarket
    : user.calendar === "international"
      ? "international"
      : "domestic";

/** Holidays apply to everyone or to one market's calendar. */
export const HOLIDAY_SCOPES = defineOptions([
  { value: "all", label: "Everyone", tone: "purple" },
  { value: "domestic", label: "Domestic only", tone: "teal" },
  { value: "international", label: "International only", tone: "indigo" },
] as const);
export type HolidayScope = ValueOf<typeof HOLIDAY_SCOPES>;

/** Leads saved before markets existed count as domestic. */
export const marketOf = (market?: string | null): Market => (market === "international" ? "international" : "domestic");

/** Call results. "Not connected" calls don't count as contacting the lead. */
export const CALL_OUTCOMES = defineOptions([
  { value: "connected", label: "Connected – spoke to them", tone: "green" },
  { value: "call_back", label: "Connected – asked to call back", tone: "teal" },
  { value: "not_interested", label: "Connected – not interested", tone: "red" },
  { value: "no_answer", label: "Not connected – no answer", tone: "amber" },
  { value: "busy", label: "Not connected – busy / call cut", tone: "amber" },
  { value: "switched_off", label: "Not connected – switched off / unreachable", tone: "amber" },
  { value: "wrong_number", label: "Not connected – wrong / invalid number", tone: "red" },
] as const);
export type CallOutcome = ValueOf<typeof CALL_OUTCOMES>;
export const NOT_CONNECTED_OUTCOMES: readonly string[] = ["no_answer", "busy", "switched_off", "wrong_number"];
export const isConnected = (outcome?: string | null) => !!outcome && !NOT_CONNECTED_OUTCOMES.includes(outcome);

export const NOTIFICATION_TYPES = defineOptions([
  { value: "lead_assigned", label: "Lead assigned" },
  { value: "lead_reassigned", label: "Lead reassigned" },
  { value: "appointment_booked", label: "Appointment booked" },
  { value: "appointment_upcoming", label: "Upcoming appointment" },
  { value: "appointment_rescheduled", label: "Appointment rescheduled" },
  { value: "appointment_cancelled", label: "Appointment cancelled" },
  { value: "appointment_outcome", label: "Record meeting outcome" },
  { value: "followup_assigned", label: "Follow-up assigned" },
  { value: "followup_due", label: "Follow-up due" },
  { value: "followup_overdue", label: "Follow-up overdue" },
  { value: "lead_converted", label: "Lead converted" },
  { value: "client_assigned", label: "Client assigned" },
  { value: "attendance_updated", label: "Attendance updated" },
  { value: "payslip_paid", label: "Salary paid" },
  { value: "leave_requested", label: "Leave request" },
  { value: "leave_decided", label: "Leave approved / rejected" },
  { value: "document_added", label: "Document added to your profile" },
  { value: "company_document", label: "New company document" },
] as const);
export type NotificationType = ValueOf<typeof NOTIFICATION_TYPES>;

/** Notification categories for the history page filter. */
export const NOTIFICATION_GROUPS = defineOptions([
  { value: "leads", label: "Leads", tone: "blue" },
  { value: "appointments", label: "Appointments", tone: "purple" },
  { value: "followups", label: "Follow-ups", tone: "teal" },
  { value: "clients", label: "Clients", tone: "green" },
  { value: "hr", label: "Attendance, leave & pay", tone: "amber" },
] as const);
export type NotificationGroup = ValueOf<typeof NOTIFICATION_GROUPS>;
export const NOTIFICATION_GROUP_TYPES: Record<NotificationGroup, NotificationType[]> = {
  leads: ["lead_assigned", "lead_reassigned", "lead_converted"],
  appointments: ["appointment_booked", "appointment_upcoming", "appointment_rescheduled", "appointment_cancelled", "appointment_outcome"],
  followups: ["followup_assigned", "followup_due", "followup_overdue"],
  clients: ["client_assigned"],
  hr: ["attendance_updated", "payslip_paid", "leave_requested", "leave_decided", "document_added", "company_document"],
};
export const notificationGroupOf = (type: string): NotificationGroup =>
  (Object.entries(NOTIFICATION_GROUP_TYPES).find(([, types]) => types.includes(type as NotificationType))?.[0] as NotificationGroup) ?? "leads";

export const AUDIT_ACTIONS = defineOptions([
  { value: "create", label: "Create", tone: "green" },
  { value: "update", label: "Update", tone: "blue" },
  { value: "delete", label: "Delete", tone: "red" },
  { value: "login", label: "Login", tone: "gray" },
  { value: "import", label: "Import", tone: "purple" },
  { value: "export", label: "Export", tone: "amber" },
] as const);
export type AuditAction = ValueOf<typeof AUDIT_ACTIONS>;

/** Admin-editable dropdown lists, with the values seeded on first run. */
export const SETTING_LISTS = {
  lead_sources: {
    label: "Lead Sources",
    defaults: ["Cold Call", "Website", "Referral", "LinkedIn", "Email Campaign", "Event", "Walk-in", "Other"],
  },
  industries: {
    label: "Industries",
    defaults: ["IT/Software", "Manufacturing", "Healthcare", "Education", "Retail", "Finance", "Real Estate", "Logistics", "Other"],
  },
  services: { label: "Services", defaults: ["Consulting", "Implementation", "Support"] },
  lost_reasons: {
    label: "Lost Reasons",
    defaults: [
      "Not interested",
      "Budget constraints",
      "Chose competitor",
      "No response",
      "Not the decision maker",
      "Timing not right",
      "Invalid contact",
      "Other",
    ],
  },
} as const;
export type SettingListKey = keyof typeof SETTING_LISTS;

export const REMINDER_RULES = {
  appointmentMinutesBefore: [60, 15],
  followUpMinutesBefore: 30,
  followUpOverdueAfterMinutes: 60,
  appointmentOutcomeAfterMinutes: 120,
} as const;

// ---------------------------------------------------------------- HR: attendance & payroll

/** `payFactor` = share of a day's salary earned (1 = paid day, 0 = loss of pay). */
export const ATTENDANCE_STATUSES = defineOptions([
  { value: "present", label: "Present", tone: "green", payFactor: 1 },
  { value: "half_day", label: "Half day", tone: "amber", payFactor: 0.5 },
  { value: "absent", label: "Absent", tone: "red", payFactor: 0 },
  { value: "paid_leave", label: "Paid leave", tone: "blue", payFactor: 1 },
  { value: "unpaid_leave", label: "Unpaid leave", tone: "purple", payFactor: 0 },
  { value: "holiday", label: "Holiday", tone: "teal", payFactor: 1 },
] as const);
export type AttendanceStatus = ValueOf<typeof ATTENDANCE_STATUSES>;
/** Statuses HR may set on a future date (planned leave and holidays). */
export const FUTURE_ATTENDANCE_STATUSES: AttendanceStatus[] = ["paid_leave", "unpaid_leave", "holiday"];

export const ATTENDANCE_RULES = {
  /** Office start time (app timezone) and grace period before a check-in counts as late. */
  officeStart: "09:30",
  lateGraceMinutes: 15,
  /** Checking out after less than this many minutes of work turns the day into a half day. */
  halfDayBelowMinutes: 240,
  /** Weekly off days (0 = Sunday … 6 = Saturday) — paid, no attendance needed. */
  weeklyOff: [0] as number[],
};
/** Default weekly offs per calendar: domestic works 5 days (Sat + Sun off), international 6 days (Sun off). */
export const DEFAULT_WEEKLY_OFF: Record<"domestic" | "international", number[]> = { domestic: [0, 6], international: [0] };

/** Colours HR can pick for a leave type. */
export const TONES = ["gray", "blue", "green", "amber", "red", "purple", "indigo", "teal"] as const satisfies readonly Tone[];

export const LEAVE_ACCRUALS = defineOptions([
  { value: "yearly", label: "Full quota on 1 January" },
  { value: "monthly", label: "Earned monthly (quota ÷ 12 each month)" },
] as const);

/**
 * Leave types created on first use (Requirement doc Module 3: SL, EL/PL, LWP). After that HR/Admin
 * edit them — and add their own — on Leaves → Leave policy; these are only the starting point.
 */
export const DEFAULT_LEAVE_TYPES = [
  { key: "sick", code: "SL", name: "Sick Leave", tone: "red", paid: true, quota: 12, backdateDays: 30, minNoticeDays: 0, description: "For illness or medical appointments. Can be applied after the fact." },
  { key: "earned", code: "EL", name: "Earned / Privilege Leave", tone: "blue", paid: true, quota: 18, backdateDays: 7, minNoticeDays: 0, description: "Planned time off — vacations, family events." },
  { key: "unpaid", code: "LWP", name: "Unpaid Leave (Leave Without Pay)", tone: "gray", paid: false, quota: null, backdateDays: 30, minNoticeDays: 0, description: "When paid balance is used up. Reduces salary for those days." },
] as const;

export const LEAVE_STATUSES = defineOptions([
  { value: "pending", label: "Pending", tone: "amber" },
  { value: "approved", label: "Approved", tone: "green" },
  { value: "rejected", label: "Rejected", tone: "red" },
  { value: "cancelled", label: "Cancelled", tone: "gray" },
] as const);
export type LeaveStatus = ValueOf<typeof LEAVE_STATUSES>;

export const PAYSLIP_STATUSES = defineOptions([
  { value: "draft", label: "Draft", tone: "amber" },
  { value: "paid", label: "Paid", tone: "green" },
] as const);
export type PayslipStatus = ValueOf<typeof PAYSLIP_STATUSES>;

/** Salary structure fields (monthly ₹), in payslip order. */
export const SALARY_EARNINGS = [
  { key: "basic", label: "Basic" },
  { key: "hra", label: "HRA" },
  { key: "otherAllowances", label: "Other allowances" },
] as const;
export const SALARY_DEDUCTIONS = [
  { key: "pf", label: "Provident fund (PF)" },
  { key: "professionalTax", label: "Professional tax" },
  { key: "tds", label: "Income tax (TDS)" },
  { key: "otherDeductions", label: "Other deductions" },
] as const;
export type EarningKey = (typeof SALARY_EARNINGS)[number]["key"];
export type DeductionKey = (typeof SALARY_DEDUCTIONS)[number]["key"];

export const PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;
export const SESSION_HOURS = 8;
export const LOGIN_MAX_ATTEMPTS = 5;
export const LOGIN_WINDOW_MINUTES = 15;
export const IMPORT_MAX_ROWS = 5000;
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
export const EXPORT_MAX_ROWS = 50000;

/** Kinds of employee documents HR keeps (Employees → Documents). */
export const EMPLOYEE_DOCUMENT_TYPES = defineOptions([
  { value: "id_proof", label: "ID proof (Aadhaar / Passport)" },
  { value: "pan", label: "PAN card" },
  { value: "address_proof", label: "Address proof" },
  { value: "photo", label: "Photo" },
  { value: "education", label: "Education certificate" },
  { value: "experience", label: "Experience / relieving letter" },
  { value: "offer_letter", label: "Offer letter" },
  { value: "appointment_letter", label: "Appointment letter" },
  { value: "contract", label: "Contract / agreement" },
  { value: "bank", label: "Bank details / cancelled cheque" },
  { value: "payslip", label: "Previous payslip" },
  { value: "other", label: "Other" },
] as const);
export type EmployeeDocumentType = ValueOf<typeof EMPLOYEE_DOCUMENT_TYPES>;

/** Documents HR shares with everyone (or one market's team) on the Documents page. */
export const COMPANY_DOCUMENT_TYPES = defineOptions([
  { value: "policy", label: "Policy", tone: "blue" },
  { value: "handbook", label: "Employee handbook", tone: "indigo" },
  { value: "holidays", label: "Holiday list", tone: "green" },
  { value: "form", label: "Form", tone: "amber" },
  { value: "template", label: "Letter / template", tone: "purple" },
  { value: "circular", label: "Circular / announcement", tone: "teal" },
  { value: "training", label: "Training material", tone: "indigo" },
  { value: "legal", label: "Company / legal document", tone: "gray" },
  { value: "other", label: "Other", tone: "gray" },
] as const);
export type CompanyDocumentType = ValueOf<typeof COMPANY_DOCUMENT_TYPES>;
/** Who sees a company document: everyone, or only one market's team (by their work calendar). */
export const DOCUMENT_AUDIENCES = defineOptions([
  { value: "all", label: "Everyone", tone: "gray" },
  { value: "domestic", label: "Domestic team", tone: "teal" },
  { value: "international", label: "International team", tone: "indigo" },
] as const);
export type DocumentAudience = ValueOf<typeof DOCUMENT_AUDIENCES>;

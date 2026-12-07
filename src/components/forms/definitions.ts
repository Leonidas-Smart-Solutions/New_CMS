/**
 * Every form in the app, defined once. Pages call these with dropdown data from the DB
 * and pass the result to <Form> / <ActionButton>.
 */
import {
  APPOINTMENT_DURATIONS,
  APPOINTMENT_MAX_DAYS_AHEAD,
  APPOINTMENT_MODES,
  ATTENDANCE_STATUSES,
  CALL_OUTCOMES,
  CLIENT_STATUSES,
  CLOSED_LEAD_STATUSES,
  LEAVE_ACCRUALS,
  HOLIDAY_SCOPES,
  MARKETS,
  MAX_AMOUNT,
  NOT_CONNECTED_OUTCOMES,
  WORK_MARKETS,
  type Market,
  TONES,
  FOLLOWUP_TYPES,
  LEAD_STATUSES,
  SALARY_DEDUCTIONS,
  SALARY_EARNINGS,
  TELECALLER_MAX_STATUS,
} from "@/lib/constants";
import type { FieldConfig, Option } from "./types";

type OptionList = { list: readonly { value: string; label: string }[] };
export const optionsOf = (c: OptionList): Option[] => c.list.map((o) => ({ value: o.value, label: o.label }));
export const toOptions = (values: readonly string[]): Option[] => values.map((v) => ({ value: v, label: v }));

/** "2026-11-27T10:30" for <input type="datetime-local"> in the browser's timezone. */
export const toLocalInput = (value?: string | Date | null) => {
  if (!value) return "";
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export type Lists = { lead_sources: string[]; industries: string[]; services: string[]; lost_reasons: string[] };
type Values = Record<string, unknown>;
/** Money fields: zero or more, capped like the server. */
const MONEY = { type: "number" as const, max: MAX_AMOUNT };
const v = (values: Values | undefined, key: string) => (values?.[key] ?? "") as string;

/** Market picker limited to the markets the user works in (fixed when they work in just one). */
export function marketField(markets: readonly Market[], current?: string): FieldConfig {
  const options = optionsOf({ list: MARKETS.list.filter((m) => markets.includes(m.value)) });
  return {
    name: "market",
    label: "Market",
    type: "select",
    required: true,
    options,
    defaultValue: current || (markets.length === 1 ? markets[0] : ""),
    placeholder: "Domestic or International",
    help: markets.length === 1 ? `You work on ${MARKETS.label(markets[0])} leads` : undefined,
  };
}

/** "Domestic / International" filter for list pages — only for people who work on both. */
export const marketFilter = (markets: readonly Market[]) =>
  markets.length > 1 ? [{ name: "market", label: "Market", type: "select" as const, options: optionsOf(MARKETS) }] : [];

export function leadFields(lists: Lists, values?: Values, assignees?: Option[], markets: readonly Market[] = MARKETS.values): FieldConfig[] {
  const fields: FieldConfig[] = [
    marketField(markets, v(values, "market") || (values ? "domestic" : "")),
    { name: "companyName", label: "Company name", required: true, maxLength: 200, defaultValue: v(values, "companyName") },
    { name: "contactPerson", label: "Contact person", required: true, personName: true, maxLength: 200, defaultValue: v(values, "contactPerson") },
    { name: "designation", label: "Designation", maxLength: 100, defaultValue: v(values, "designation") },
    { name: "phone", label: "Contact number", type: "tel", required: true, defaultValue: v(values, "phone"), checkDuplicate: !values, placeholder: "98765 43210 or +44 7911 123456", help: "International: include the country code (e.g. +1 415 555 2671)" },
    { name: "email", label: "Email", type: "email", defaultValue: v(values, "email"), checkDuplicate: !values },
    { name: "website", label: "Company website", type: "url", maxLength: 500, defaultValue: v(values, "website") },
    { name: "industry", label: "Industry", type: "select", options: toOptions(lists.industries), defaultValue: v(values, "industry") },
    { name: "location", label: "Location", maxLength: 200, defaultValue: v(values, "location") },
    { name: "source", label: "Lead source", type: "select", required: true, options: toOptions(lists.lead_sources), defaultValue: v(values, "source") },
    { name: "dealValue", label: "Deal value (₹)", ...MONEY, defaultValue: v(values, "dealValue") },
  ];
  if (assignees) fields.push({ name: "assignedTo", label: "Assign to", type: "select", options: assignees, placeholder: "Leave unassigned" });
  fields.push({ name: "remarks", label: "Remarks", type: "textarea", maxLength: 2000, defaultValue: v(values, "remarks") });
  return fields;
}

/** `limited` = the role lacks "move leads past Appointment Booked" (telecaller rule). */
export function statusFields(current: string, limited: boolean): FieldConfig[] {
  const maxRank = limited ? LEAD_STATUSES.values.indexOf(TELECALLER_MAX_STATUS) : Infinity;
  const manual = ["new", "contacted", "interested", "follow_up_required", "proposal_shared", "negotiation"];
  const options = LEAD_STATUSES.list.filter(
    (s) => manual.includes(s.value) && s.value !== current && LEAD_STATUSES.values.indexOf(s.value) <= maxRank,
  );
  return [
    { name: "status", label: "New status", type: "select", required: true, options: optionsOf({ list: options }) },
    { name: "followUpAt", label: "Follow-up date & time", type: "datetime", required: true, future: true, showIf: { field: "status", equals: "follow_up_required" } },
    { name: "followUpType", label: "Follow-up type", type: "select", options: optionsOf(FOLLOWUP_TYPES), defaultValue: "call", showIf: { field: "status", equals: "follow_up_required" } },
    { name: "dealValue", label: "Deal value (₹)", ...MONEY, showIf: { field: "status", equals: ["proposal_shared", "negotiation"] } },
    { name: "remark", label: "Remark", type: "textarea", maxLength: 1000 },
  ];
}

export function assignFields(assignees: Option[], reassign: boolean): FieldConfig[] {
  return [
    { name: "toUserIds", label: reassign ? "Reassign to" : "Assign to", type: "select", required: true, options: assignees, asArray: true },
    { name: "reason", label: "Reason", required: reassign, minLength: reassign ? 3 : undefined, maxLength: 300, placeholder: reassign ? "e.g. BDR on leave" : "Optional note" },
    ...(reassign ? [{ name: "moveOpenWork", label: "Move pending follow-ups and appointments too", type: "checkbox" as const, defaultValue: true }] : []),
  ];
}

const CONNECTED_OUTCOMES = CALL_OUTCOMES.values.filter((o) => !NOT_CONNECTED_OUTCOMES.includes(o));

/** Call outcome, notes and (for not-connected calls) when to try again. */
const callFields = (): FieldConfig[] => [
  { name: "outcome", label: "How did the call go?", type: "select", options: optionsOf(CALL_OUTCOMES), requiredWhen: { field: "type", equals: "call", message: "Choose how the call went" }, showIf: { field: "type", equals: "call" } },
  { name: "retryAt", label: "Try again at (optional)", type: "datetime", future: true, help: "Adds a call follow-up so it shows up in your list", showIf: { field: "outcome", equals: [...NOT_CONNECTED_OUTCOMES] } },
];

export function interactionFields(): FieldConfig[] {
  return [
    { name: "type", label: "Type", type: "select", required: true, options: optionsOf({ list: [
      { value: "call", label: "Call" }, { value: "email", label: "Email" }, { value: "meeting", label: "Meeting" }, { value: "note", label: "Note" },
    ] }), defaultValue: "call" },
    ...callFields(),
    { name: "description", label: "What happened?", type: "textarea", maxLength: 2000, requiredWhen: { field: "outcome", equals: [...NOT_CONNECTED_OUTCOMES], not: true, message: "Write what happened" }, placeholder: "Optional for not-connected calls" },
    { name: "occurredAt", label: "When (leave empty for now)", type: "datetime", notFuture: true },
  ];
}

/** The quick "Log call" dialog on a lead. */
export function logCallFields(): FieldConfig[] {
  return [
    ...callFields().map((f) => ({ ...f, showIf: f.name === "outcome" ? undefined : f.showIf, required: f.name === "outcome" ? true : f.required, requiredWhen: undefined })),
    { name: "description", label: "Notes", type: "textarea", maxLength: 2000, requiredWhen: { field: "outcome", equals: CONNECTED_OUTCOMES, message: "Note what was discussed" }, placeholder: "What was discussed (optional if not connected)" },
  ];
}

/** Searchable lead picker shared by the booking and follow-up forms (open leads in the user's scope). */
const LEAD_PICKER: FieldConfig = { name: "lead", label: "Lead", type: "search-select", required: true, optionsUrl: "/api/leads/options", wide: true };

export function followUpFields(assignees?: Option[], leadPicker = false): FieldConfig[] {
  return [
    ...(leadPicker ? [LEAD_PICKER] : []),
    { name: "dueAt", label: "Date & time", type: "datetime", required: true, future: true },
    { name: "type", label: "Type", type: "select", required: true, options: optionsOf(FOLLOWUP_TYPES), defaultValue: "call" },
    ...(assignees?.length ? [{ name: "assignedTo", label: "Assign to", type: "select" as const, options: assignees, placeholder: "Lead's BDR (default)" }] : []),
    { name: "notes", label: "Notes", type: "textarea", maxLength: 1000 },
  ];
}

export const completeFollowUpFields = (): FieldConfig[] => [{ name: "outcome", label: "Outcome", type: "textarea", required: true, maxLength: 1000 }];
export const rescheduleFields = (dateField: string, current?: string): FieldConfig[] => [
  { name: dateField, label: "New date & time", type: "datetime", required: true, future: true, defaultValue: toLocalInput(current) },
  { name: "reason", label: "Reason", required: true, minLength: 3, maxLength: 500 },
];
export const reasonFields = (label = "Reason"): FieldConfig[] => [{ name: "reason", label, type: "textarea", required: true, minLength: 3, maxLength: 500 }];

const DURATIONS: Option[] = APPOINTMENT_DURATIONS.map((m) => ({ value: String(m), label: m < 60 ? `${m} minutes` : `${m / 60} hour${m > 60 ? "s" : ""}` }));

export function appointmentFields(bdrs: Option[], defaults: { bdr?: string; scheduledAt?: string } = {}, leadPicker = false): FieldConfig[] {
  return [
    ...(leadPicker ? [LEAD_PICKER] : []),
    { name: "scheduledAt", label: "Date & time", type: "datetime", required: true, future: true, maxDaysAhead: APPOINTMENT_MAX_DAYS_AHEAD, defaultValue: defaults.scheduledAt ?? "" },
    { name: "durationMins", label: "Duration", type: "select", required: true, options: DURATIONS, defaultValue: "30" },
    { name: "assignedBdr", label: "BDR", type: "select", required: true, options: bdrs, defaultValue: defaults.bdr ?? "" },
    { name: "mode", label: "Mode", type: "select", required: true, options: optionsOf(APPOINTMENT_MODES), defaultValue: "online" },
    { name: "meetingLink", label: "Meeting link", type: "url", required: true, showIf: { field: "mode", equals: "online" }, wide: true, placeholder: "https://meet.google.com/abc-defg-hij", help: "Google Meet, Zoom or Teams link the client will join.", maxLength: 500 },
    { name: "location", label: "Location", required: true, showIf: { field: "mode", equals: "offline" }, wide: true, placeholder: "Office address or landmark", minLength: 3, maxLength: 500 },
    { name: "remarks", label: "Remarks", type: "textarea", placeholder: "Agenda, people attending, anything the BDR should know", maxLength: 1000 },
  ];
}

export const completeAppointmentFields = (): FieldConfig[] => [
  { name: "remarks", label: "Meeting remarks", type: "textarea", required: true, maxLength: 2000 },
  { name: "nextStep", label: "Next step", type: "select", required: true, defaultValue: "none", options: [
    { value: "proposal_shared", label: "Proposal to be shared" },
    { value: "negotiation", label: "Move to negotiation" },
    { value: "follow_up", label: "Needs a follow-up" },
    { value: "convert", label: "Agreed — convert to client" },
    { value: "lost", label: "Not interested — mark lost" },
    { value: "none", label: "Decide later" },
  ] },
];

export function convertFields(lead: Values, lists: Lists, managers: Option[], defaultManager?: string): FieldConfig[] {
  return [
    { name: "companyName", label: "Company name", required: true, maxLength: 200, defaultValue: v(lead, "companyName") },
    { name: "contactPerson", label: "Contact person", required: true, personName: true, maxLength: 200, defaultValue: v(lead, "contactPerson") },
    { name: "email", label: "Email", type: "email", defaultValue: v(lead, "email") },
    { name: "phone", label: "Contact number", type: "tel", required: true, defaultValue: v(lead, "phone") },
    { name: "industry", label: "Industry", type: "select", options: toOptions(lists.industries), defaultValue: v(lead, "industry") },
    { name: "agreementStartDate", label: "Agreement start date", type: "date", required: true },
    { name: "services", label: "Services provided", type: "multiselect", required: true, options: toOptions(lists.services), wide: true },
    { name: "contractValue", label: "Contract value (₹)", ...MONEY, defaultValue: v(lead, "dealValue") },
    { name: "accountManager", label: "Account manager", type: "select", required: true, options: managers, defaultValue: defaultManager ?? "" },
    { name: "address", label: "Address", type: "textarea", maxLength: 500 },
    { name: "remarks", label: "Remarks", type: "textarea", maxLength: 2000 },
  ];
}

export const lostFields = (lists: Lists): FieldConfig[] => [
  { name: "lostReason", label: "Lost reason", type: "select", required: true, options: toOptions(lists.lost_reasons) },
  { name: "lostNote", label: "Note", type: "textarea", maxLength: 1000 },
];

export const reopenFields = (isConverted: boolean): FieldConfig[] => [
  { name: "status", label: "Reopen as", type: "select", required: true, defaultValue: "contacted", options: optionsOf({ list: LEAD_STATUSES.list.filter((s) => !CLOSED_LEAD_STATUSES.includes(s.value)) }) },
  { name: "reason", label: "Reason", type: "textarea", required: true, minLength: 3, maxLength: 500 },
  ...(isConverted ? [{ name: "deactivateClient", label: "Set the linked client to Inactive", type: "checkbox" as const }] : []),
];

export function clientFields(client: Values, lists: Lists, managers: Option[] | null): FieldConfig[] {
  return [
    { name: "companyName", label: "Company name", required: true, maxLength: 200, defaultValue: v(client, "companyName") },
    { name: "contactPerson", label: "Contact person", required: true, personName: true, maxLength: 200, defaultValue: v(client, "contactPerson") },
    { name: "email", label: "Email", type: "email", defaultValue: v(client, "email") },
    { name: "phone", label: "Contact number", type: "tel", required: true, defaultValue: v(client, "phone") },
    { name: "industry", label: "Industry", type: "select", options: toOptions(lists.industries), defaultValue: v(client, "industry") },
    { name: "agreementStartDate", label: "Agreement start date", type: "date", defaultValue: v(client, "agreementStartDate").slice(0, 10) },
    { name: "services", label: "Services provided", type: "multiselect", options: toOptions(lists.services), defaultValue: (client.services as string[]) ?? [], wide: true },
    { name: "contractValue", label: "Contract value (₹)", ...MONEY, defaultValue: v(client, "contractValue") },
    ...(managers ? [{ name: "accountManager", label: "Account manager", type: "select" as const, options: managers, defaultValue: v(client, "accountManagerId") }] : []),
    { name: "address", label: "Address", type: "textarea", maxLength: 500, defaultValue: v(client, "address") },
    { name: "remarks", label: "Remarks", type: "textarea", maxLength: 2000, defaultValue: v(client, "remarks") },
  ];
}

export const clientStatusFields = (current: string): FieldConfig[] => [
  { name: "status", label: "Status", type: "select", required: true, defaultValue: current, options: optionsOf(CLIENT_STATUSES) },
  { name: "statusReason", label: "Reason (required unless Active)", type: "textarea", maxLength: 500, requiredWhen: { field: "status", equals: ["active", current], not: true, message: "Give a reason for this status" } },
];

/** `roles` = roles the viewer may give; `teamRoles` = keys of roles that require a team. */
/**
 * `lockedRoles` = roles locked to a market (e.g. International Admin): "Works on" is hidden for them because the
 * role decides it. `actorMarkets` = the markets the person filling the form works on (they can't grant others).
 */
export function employeeFields(
  teams: Option[],
  values: Values | undefined,
  roles: Option[],
  teamRoles: string[],
  lockedRoles: Record<string, Market> = {},
  actorMarkets: readonly Market[] = MARKETS.values,
): FieldConfig[] {
  const needTeam = roles.filter((r) => teamRoles.includes(r.value)).map((r) => r.label);
  const unlocked = roles.map((r) => r.value).filter((key) => !lockedRoles[key]);
  const locked = roles.filter((r) => lockedRoles[r.value]).map((r) => `${r.label}: ${MARKETS.label(lockedRoles[r.value])} only`);
  // Only the markets the person filling the form works on can be handed out.
  const workOptions = optionsOf({ list: WORK_MARKETS.list.filter((w) => (w.value === "both" ? actorMarkets.length === 2 : actorMarkets.includes(w.value))) });
  const workDefault = v(values, "workMarket") || (actorMarkets.length === 1 ? actorMarkets[0] : "both");
  return [
    { name: "name", label: "Full name", required: true, personName: true, maxLength: 100, defaultValue: v(values, "name") },
    { name: "email", label: "Email (login)", type: "email", required: true, defaultValue: v(values, "email") },
    { name: "phone", label: "Phone", type: "tel", defaultValue: v(values, "phone"), placeholder: "98765 43210" },
    { name: "designation", label: "Designation", maxLength: 100, defaultValue: v(values, "designation") },
    { name: "role", label: "Role", type: "select", required: true, options: roles, defaultValue: v(values, "role"), help: locked.length ? `Locked to a market — ${locked.join(", ")}` : undefined },
    { name: "workMarket", label: "Works on", type: "select", required: true, options: workOptions, defaultValue: workDefault, help: "Which leads, clients and meetings they see and can be given", showIf: { field: "role", equals: unlocked } },
    { name: "calendar", label: "Work calendar", type: "select", required: true, options: optionsOf(MARKETS), defaultValue: v(values, "calendar") || "domestic", help: "Weekly offs, timings, holidays and HR team for someone on both markets", showIf: { field: "workMarket", equals: "both", and: { field: "role", equals: unlocked } } },
    { name: "team", label: "Team", type: "select", options: teams, defaultValue: v(values, "teamId"), help: needTeam.length ? `Required for ${needTeam.join(", ")}` : undefined, requiredWhen: { field: "role", equals: teamRoles, message: "Team is required for this role" } },
    ...(values ? [] : [{ name: "password", label: "Initial password", type: "password" as const, required: true, strongPassword: true, help: "At least 8 characters with a letter and a number. They change it on first login." }]),
  ];
}

export const teamFields = (managers: Option[], values?: Values): FieldConfig[] => [
  { name: "name", label: "Team name", required: true, maxLength: 100, defaultValue: v(values, "name") },
  { name: "manager", label: "Manager", type: "select", options: managers, defaultValue: v(values, "managerId") },
  { name: "description", label: "Description", type: "textarea", maxLength: 300, defaultValue: v(values, "description") },
];

// ---------------------------------------------------------------- HR: attendance & payroll

const STATUS_OPTIONS = ATTENDANCE_STATUSES.list.map((s) => ({ value: s.value, label: s.label }));

/** HR marks or corrects one day. Pass `employees` to pick the person (otherwise `values.user` is fixed via extra). */
export function markAttendanceFields(values: Values = {}, employees?: Option[]): FieldConfig[] {
  return [
    ...(employees ? [{ name: "user", label: "Employee", type: "select" as const, required: true, options: employees, defaultValue: v(values, "user") }] : []),
    { name: "day", label: "Date", type: "date", required: true, defaultValue: v(values, "day") },
    { name: "status", label: "Status", type: "select", required: true, options: STATUS_OPTIONS, defaultValue: v(values, "status") || "present", help: "Future dates: leave or holiday only" },
    { name: "checkIn", label: "Check-in time", type: "datetime", notFuture: true, defaultValue: toLocalInput(values.checkIn as string), showIf: { field: "status", equals: ["present", "half_day"] } },
    { name: "checkOut", label: "Check-out time", type: "datetime", notFuture: true, after: { field: "checkIn", message: "Check-out must be after check-in" }, defaultValue: toLocalInput(values.checkOut as string), showIf: { field: "status", equals: ["present", "half_day"] } },
    { name: "remarks", label: "Remarks", type: "textarea", maxLength: 500, defaultValue: v(values, "remarks") },
  ];
}

/** `markets` = the markets the HR person works in: on both they choose who gets the holiday; otherwise it's their calendar's. */
export const holidayFields = (day: string, markets: readonly Market[] = MARKETS.values, scope?: string): FieldConfig[] => [
  { name: "day", label: "Date", type: "date", required: true, defaultValue: day },
  { name: "name", label: "Holiday name", placeholder: "e.g. Diwali", required: true, maxLength: 100 },
  ...(markets.length > 1
    ? [{ name: "market", label: "Holiday for", type: "select" as const, required: true, options: optionsOf(HOLIDAY_SCOPES), defaultValue: scope ?? "all", help: "Domestic and international teams can keep different holidays" }]
    : []),
];

const WEEKDAY_OPTIONS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((label, i) => ({ value: String(i), label }));

/** Weekly offs and office timings (HR/Admin). */
export const attendanceRulesFields = (rules: { weeklyOff: number[]; officeStart: string; lateGraceMinutes: number; halfDayBelowMinutes: number }): FieldConfig[] => [
  { name: "weeklyOff", label: "Weekly off days", type: "multiselect", options: WEEKDAY_OPTIONS, defaultValue: rules.weeklyOff.map(String), help: "e.g. Sunday only, or Saturday + Sunday", wide: true },
  { name: "officeStart", label: "Office start time (24h)", placeholder: "09:30", required: true, maxLength: 5, pattern: "^([01]\\d|2[0-3]):[0-5]\\d$", patternMessage: "Use 24-hour time, e.g. 09:30", defaultValue: rules.officeStart },
  { name: "lateGraceMinutes", label: "Grace period (minutes)", type: "number", required: true, integer: true, max: 240, defaultValue: rules.lateGraceMinutes, help: "Check-in after start + grace = Late" },
  { name: "halfDayHours", label: "Half day if worked less than (hours)", type: "number", required: true, min: 0.5, max: 12, defaultValue: rules.halfDayBelowMinutes / 60 },
];

// ---------------------------------------------------------------- Leave

type LeaveTypeOption = { key: string; code: string; name: string; paid: boolean; quota: number | null; allowHalfDay?: boolean };
type BalanceOption = { type: string; available: number | null; pending: number };

/** Apply form: each active type shows how many days are free right now. */
export const applyLeaveFields = (types: LeaveTypeOption[], balances: BalanceOption[] = []): FieldConfig[] => [
  {
    name: "type",
    label: "Leave type",
    type: "select",
    required: true,
    options: types.map((t) => {
      const b = balances.find((x) => x.type === t.key);
      const free = b && b.available != null ? ` — ${b.available - b.pending} days free` : t.paid ? "" : " — unpaid";
      return { value: t.key, label: `${t.name} (${t.code})${free}` };
    }),
  },
  { name: "from", label: "From", type: "date", required: true },
  { name: "to", label: "To", type: "date", required: true, after: { field: "from", message: "End date can't be before the start date", orEqual: true } },
  { name: "halfDay", label: "Half day (single date only)", type: "checkbox" },
  { name: "reason", label: "Reason", type: "textarea", required: true, wide: true, maxLength: 1000 },
];

export const leaveDecisionFields = (reject: boolean): FieldConfig[] => [
  { name: "comment", label: reject ? "Reason for rejection" : "Comment (optional)", type: "textarea", required: reject, maxLength: 500 },
];

/** Add / edit a leave type and all of its rules (HR/Admin). */
export function leaveTypeFields(values: Values = {}): FieldConfig[] {
  const editing = !!values.code;
  const unlimited = editing && values.quota == null;
  const num = (name: string, label: string, help: string, fallback = 0): FieldConfig => ({
    name,
    label,
    type: "number",
    required: true,
    integer: true,
    max: 365,
    help,
    defaultValue: (values[name] as number | undefined) ?? fallback,
  });
  return [
    { name: "name", label: "Leave name", required: true, maxLength: 60, placeholder: "e.g. Casual Leave", defaultValue: v(values, "name") },
    { name: "code", label: "Short code", required: true, placeholder: "e.g. CL", maxLength: 6, pattern: "^[A-Za-z][A-Za-z0-9]{1,5}$", patternMessage: "2–6 letters/numbers starting with a letter, e.g. CL", defaultValue: v(values, "code"), help: "2–6 letters, shown on badges" },
    { name: "description", label: "Description (shown to employees)", type: "textarea", wide: true, maxLength: 300, defaultValue: v(values, "description") },
    { name: "paid", label: "Paid leave (unticked = loss of pay in payroll)", type: "checkbox", defaultValue: editing ? !!values.paid : true },
    { name: "unlimited", label: "No yearly limit", type: "checkbox", defaultValue: unlimited },
    { ...num("quota", "Days per year", "Yearly entitlement for every employee", 12), integer: false, required: true, showIf: { field: "unlimited", equals: "false" } },
    {
      name: "accrual",
      label: "How days are given",
      type: "select",
      required: true,
      options: optionsOf(LEAVE_ACCRUALS),
      defaultValue: v(values, "accrual") || "yearly",
      showIf: { field: "unlimited", equals: "false" },
    },
    { ...num("carryForwardMax", "Carry forward (max days)", "Unused days moved to next year; 0 = none"), showIf: { field: "unlimited", equals: "false" } },
    num("minNoticeDays", "Minimum notice (days)", "Apply at least this many days before; 0 = same day"),
    num("backdateDays", "Can apply for past days (up to)", "e.g. 30 for sick leave; 0 = future only", 7),
    num("maxConsecutiveDays", "Max days in one request", "0 = no limit"),
    { name: "allowHalfDay", label: "Allow half days", type: "checkbox", defaultValue: editing ? !!values.allowHalfDay : true },
    { name: "includeOffDays", label: "Count weekends & holidays inside the dates (sandwich rule)", type: "checkbox", defaultValue: !!values.includeOffDays },
    {
      name: "tone",
      label: "Badge colour",
      type: "select",
      required: true,
      options: TONES.map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) })),
      defaultValue: v(values, "tone") || "blue",
    },
    ...(editing ? [{ name: "active", label: "Active (employees can apply)", type: "checkbox" as const, defaultValue: !!values.active }] : []),
  ];
}

export const adjustLeaveFields = (types: LeaveTypeOption[], employees: Option[], year: number, user?: string): FieldConfig[] => [
  ...(user ? [] : [{ name: "user", label: "Employee", type: "select" as const, required: true, options: employees }]),
  { name: "type", label: "Leave type", type: "select", required: true, options: types.filter((t) => t.quota != null).map((t) => ({ value: t.key, label: `${t.name} (${t.code})` })) },
  { name: "direction", label: "Change", type: "select", required: true, defaultValue: "add", options: [{ value: "add", label: "Add days" }, { value: "deduct", label: "Deduct days" }] },
  { name: "days", label: "Days", type: "number", required: true, min: 0.5, max: 365, help: "Half days allowed, e.g. 1.5" },
  { name: "year", label: "Year", type: "number", required: true, integer: true, min: 2000, max: 2100, defaultValue: year },
  { name: "reason", label: "Reason", required: true, minLength: 3, maxLength: 300, placeholder: "e.g. Joined mid-year, special grant" },
];

export const fillUnmarkedFields = (): FieldConfig[] => [
  { name: "status", label: "Set every unmarked past working day to", type: "select", required: true, options: STATUS_OPTIONS, defaultValue: "present" },
];

export function salaryFields(values: Values = {}): FieldConfig[] {
  const amount = (key: string, label: string, required = false): FieldConfig => ({
    name: key,
    label: `${label} (₹ / month)`,
    ...MONEY,
    min: required ? 1 : 0,
    required,
    defaultValue: (values[key] as number | undefined) ?? (required ? "" : 0),
  });
  return [
    ...SALARY_EARNINGS.map((e) => amount(e.key, e.label, e.key === "basic")),
    ...SALARY_DEDUCTIONS.map((d) => amount(d.key, d.label)),
    { name: "effectiveFrom", label: "Effective from", type: "date", defaultValue: values.effectiveFrom ? String(values.effectiveFrom).slice(0, 10) : "" },
    { name: "bankAccount", label: "Bank account (last digits / reference)", maxLength: 40, defaultValue: v(values, "bankAccount") },
  ];
}

export const adjustPayslipFields = (values: Values = {}): FieldConfig[] => [
  { name: "bonus", label: "Bonus / incentive (₹)", ...MONEY, defaultValue: (values.bonus as number) ?? 0 },
  { name: "extraDeduction", label: "One-off deduction (₹)", ...MONEY, defaultValue: (values.extraDeduction as number) ?? 0, help: "e.g. salary advance recovery" },
  { name: "remarks", label: "Remarks (shown on the payslip)", type: "textarea", maxLength: 500, defaultValue: v(values, "remarks") },
];

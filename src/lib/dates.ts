/** Timezone-aware date helpers, shared by server and browser. All times are stored in UTC. */

export const APP_TIMEZONE = process.env.NEXT_PUBLIC_APP_TIMEZONE || "Asia/Kolkata";

const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;

/** Milliseconds the timezone is ahead of UTC at `date`. */
function tzOffset(date: Date, tz = APP_TIMEZONE) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const p = Object.fromEntries(parts.map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000;
}

export function startOfDay(date = new Date()) {
  const offset = tzOffset(date);
  const local = new Date(date.getTime() + offset);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - offset);
}

export const endOfDay = (date = new Date()) => new Date(startOfDay(date).getTime() + DAY - 1);
export const addMinutes = (date: Date, minutes: number) => new Date(date.getTime() + minutes * MINUTE);
export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY);

export function startOfMonth(date = new Date()) {
  const offset = tzOffset(date);
  const local = new Date(date.getTime() + offset);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - offset);
}

/** Hour of day (0–23) in the app timezone. */
export function hourOf(date: Date | string) {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: APP_TIMEZONE, hour: "numeric", hourCycle: "h23" }).format(new Date(date)));
}

/** First day of the month `n` months away from the month containing `date`. */
export function addMonths(date: Date, n: number) {
  const [y, m] = toDateInput(date).split("-").map(Number);
  return startOfMonth(new Date(Date.UTC(y, m - 1 + n, 15)));
}

export function formatMonth(date: Date | string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: APP_TIMEZONE, month: "long", year: "numeric" }).format(new Date(date));
}

/** Monday of the week containing `date` (app timezone). */
export function startOfWeek(date = new Date()) {
  const day = new Intl.DateTimeFormat("en-US", { timeZone: APP_TIMEZONE, weekday: "short" }).format(date);
  const index = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(day);
  return startOfDay(addDays(date, -index));
}

/** "2026-11-27" in the app timezone. */
export function toDateInput(date: Date | string = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIMEZONE }).format(new Date(date));
}

/** Parse "YYYY-MM-DD" as a calendar day in the app timezone. */
export function parseDateInput(value: string) {
  const [y, m, d] = value.split("-").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, 12));
  return startOfDay(guess);
}

/** `from`/`to` query params → Mongo range, defaulting to the current month. */
export function parseDateRange(from?: string | null, to?: string | null) {
  const start = from ? parseDateInput(from) : startOfMonth();
  const end = to ? endOfDay(parseDateInput(to)) : endOfDay();
  return { start, end, from: toDateInput(start), to: toDateInput(end) };
}

// ---------------------------------------------------------------- Calendar days & months (attendance, payroll)

/** Minutes since midnight in the app timezone (09:45 → 585). */
export function minutesOfDay(date: Date | string) {
  const [h, m] = new Intl.DateTimeFormat("en-US", { timeZone: APP_TIMEZONE, hour: "numeric", minute: "numeric", hourCycle: "h23" })
    .format(new Date(date))
    .split(":")
    .map(Number);
  return h * 60 + m;
}

/** "09:30" → 570 */
export const parseClock = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** "2026-11" for the month containing `date` (app timezone). */
export const monthKey = (date: Date | string = new Date()) => toDateInput(date).slice(0, 7);

export const isMonthKey = (value?: string | null): value is string => !!value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/** Every calendar day of a "YYYY-MM" month as "YYYY-MM-DD". */
export function daysOfMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

/** Day of week for "YYYY-MM-DD" (0 = Sunday). A calendar day's weekday doesn't depend on timezone. */
export function weekdayOf(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** "2026-11" moved by n months. */
export function shiftMonth(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** "November 2026" for a "YYYY-MM" key. */
export const formatMonthKey = (month: string) => formatMonth(parseDateInput(`${month}-15`));

/** "Mon, 30 Nov" for a "YYYY-MM-DD" key. */
export const formatDay = (day: string) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: APP_TIMEZONE, weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(parseDateInput(day));

/** 485 → "8h 05m" */
export const formatMinutes = (minutes?: number | null) =>
  minutes == null ? "—" : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;

export function formatDate(value?: Date | string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", { timeZone: APP_TIMEZONE, dateStyle: "medium" }).format(new Date(value));
}

export function formatDateTime(value?: Date | string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: APP_TIMEZONE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function formatTime(value?: Date | string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", { timeZone: APP_TIMEZONE, timeStyle: "short" }).format(new Date(value));
}

export function formatCurrency(value?: number | null) {
  if (value == null) return "—";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
}

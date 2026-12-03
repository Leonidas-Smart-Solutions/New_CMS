import "server-only";
import { cache } from "react";
import { z } from "zod";
import type { SessionUser } from "@/lib/auth";
import { ATTENDANCE_RULES, DEFAULT_WEEKLY_OFF, HOLIDAY_SCOPES, IMPORT_MAX_BYTES, MARKETS, type HolidayScope, type Market } from "@/lib/constants";
import { badRequest, conflict, forbidden, notFound } from "@/lib/errors";
import { readSpreadsheet, templateXlsx } from "@/lib/excel";
import { formatDay } from "@/lib/dates";
import { dayString, parse, requiredText } from "@/lib/validation";
import { Holiday, Setting } from "@/models";
import { audit, diff } from "./audit.service";

/**
 * HR/Admin configuration for attendance: weekly offs, office timings and the holiday calendar —
 * one set per market (domestic / international), since the two teams keep different working weeks.
 * Everything that decides whether a day is a working day reads from here.
 */

export type AttendanceRules = {
  /** 0 = Sunday … 6 = Saturday */
  weeklyOff: number[];
  officeStart: string;
  lateGraceMinutes: number;
  halfDayBelowMinutes: number;
};

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
/** Domestic keeps the original key so rules saved before markets existed stay in force. */
const rulesKey = (market: Market) => (market === "international" ? "attendance_rules_international" : "attendance_rules");
const defaultRules = (market: Market): AttendanceRules => ({ ...ATTENDANCE_RULES, weeklyOff: [...DEFAULT_WEEKLY_OFF[market]] });

/** Saved rules for a market's calendar (or the defaults), loaded once per request. */
export const getAttendanceRules = cache(async (market: Market = "domestic"): Promise<AttendanceRules> => {
  const saved = await Setting.findOne({ key: rulesKey(market) }).lean();
  return { ...defaultRules(market), ...((saved?.values as Partial<AttendanceRules>) ?? {}) };
});

/** HR changes only the calendars of markets they work in. */
function assertMarket(actor: SessionUser, market: Market, what: string) {
  if (!actor.markets.includes(market)) throw forbidden(`You can't change the ${MARKETS.label(market)} ${what}`);
}

const rulesSchema = z.object({
  weeklyOff: z
    .preprocess((v) => (v == null || v === "" ? [] : ([] as unknown[]).concat(v)), z.array(z.coerce.number().int().min(0).max(6)))
    .transform((days) => [...new Set(days)].sort())
    .refine((days) => days.length <= 6, "Keep at least one working day"),
  officeStart: z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time, e.g. 09:30"),
  lateGraceMinutes: z.coerce.number({ error: "Enter minutes" }).int("Use whole minutes").min(0, "Must be zero or more").max(240, "Keep the grace period within 240 minutes"),
  halfDayHours: z.coerce.number({ error: "Enter hours" }).min(0.5, "Must be at least 0.5 hours").max(12, "Must be 12 hours or less"),
  market: z.enum(MARKETS.values).default("domestic"),
});

/** HR/Admin changes weekly offs and timings. Affects attendance from now on and payroll when (re)generated. */
export async function saveAttendanceRules(actor: SessionUser, body: unknown) {
  const input = parse(rulesSchema, body);
  assertMarket(actor, input.market, "work calendar");
  const before = await getAttendanceRules(input.market);
  const rules: AttendanceRules = {
    weeklyOff: input.weeklyOff,
    officeStart: input.officeStart,
    lateGraceMinutes: input.lateGraceMinutes,
    halfDayBelowMinutes: Math.round(input.halfDayHours * 60),
  };
  await Setting.updateOne({ key: rulesKey(input.market) }, { values: rules }, { upsert: true });
  await audit({ user: actor._id, action: "update", entity: "setting", entityCode: rulesKey(input.market), changes: diff(before, rules) });
}

export const weeklyOffLabel = (days: number[]) => (days.length ? days.map((d) => WEEKDAYS[d]).join(" & ") : "None");

// ---------------------------------------------------------------- Work calendar

/** What payroll and attendance need to classify a day: weekly offs plus holidays in the range. */
export type WorkCalendar = { weeklyOff: number[]; holidays: Map<string, string> };

/** Holidays that apply to a market's calendar (company-wide ones plus that market's own). */
const holidaysFor = (market: Market) => ({ market: { $in: ["all", market, null] as HolidayScope[] } });

export async function getWorkCalendar(from: string, to: string, market: Market = "domestic"): Promise<WorkCalendar> {
  const [rules, holidays] = await Promise.all([getAttendanceRules(market), Holiday.find({ day: { $gte: from, $lte: to }, ...holidaysFor(market) }).lean()]);
  return { weeklyOff: rules.weeklyOff, holidays: new Map(holidays.map((h) => [h.day, h.name])) };
}

export const monthCalendar = (month: string, market: Market = "domestic") => getWorkCalendar(`${month}-01`, `${month}-31`, market);

/** Both calendars for a range — for screens that list domestic and international people together. */
export async function calendarsFor(from: string, to: string) {
  const [domestic, international] = await Promise.all([getWorkCalendar(from, to, "domestic"), getWorkCalendar(from, to, "international")]);
  return (market: Market) => (market === "international" ? international : domestic);
}
export const monthCalendars = (month: string) => calendarsFor(`${month}-01`, `${month}-31`);

// ---------------------------------------------------------------- Holidays

export type HolidayRow = { _id: string; day: string; name: string; market: HolidayScope };

/** Holidays visible to the viewer: company-wide ones and those of the markets they work in. */
export async function listHolidays(year: number, markets: readonly Market[] = MARKETS.values): Promise<HolidayRow[]> {
  const rows = await Holiday.find({ day: { $gte: `${year}-01-01`, $lte: `${year}-12-31` }, market: { $in: ["all", null, ...markets] as HolidayScope[] } }).sort({ day: 1 }).lean();
  return rows.map((h) => ({ _id: String(h._id), day: h.day, name: h.name, market: (h.market as HolidayScope) ?? "all" }));
}

/** "all" holidays touch both calendars, so only someone working on both markets may add or change them. */
function assertHolidayScope(actor: SessionUser, scope: HolidayScope) {
  if (scope === "all" ? actor.markets.length < 2 : !actor.markets.includes(scope)) {
    throw forbidden(scope === "all" ? "Only someone who works on both markets can set a holiday for everyone" : `You can't change the ${MARKETS.label(scope)} holiday calendar`);
  }
}
/** Single-market HR adds holidays to their own calendar by default. */
const defaultScope = (actor: SessionUser): HolidayScope => (actor.markets.length === 1 ? actor.markets[0] : "all");

const holidaySchema = z.object({
  day: dayString("Date"),
  name: requiredText("Holiday name", 100),
  market: z.preprocess((v) => (v === "" ? undefined : v), z.enum(HOLIDAY_SCOPES.values, "Choose who gets this holiday").optional()),
});

/** Adds a holiday, or renames the one already on that date (one holiday per date). */
export async function saveHoliday(actor: SessionUser, body: unknown) {
  const { day, name, market: picked } = parse(holidaySchema, body);
  const market = picked ?? defaultScope(actor);
  assertHolidayScope(actor, market);
  const existing = await Holiday.findOne({ day }).lean();
  if (existing) {
    const scope = (existing.market as HolidayScope) ?? "all";
    if (scope !== market) {
      throw conflict(`${formatDay(day)} is already "${existing.name}" for ${HOLIDAY_SCOPES.label(scope).toLowerCase()}. Remove it first or ask someone who works on both markets.`, { day: "Already a holiday" });
    }
  }
  await Holiday.updateOne({ day }, { $set: { name, market }, $setOnInsert: { createdBy: actor._id } }, { upsert: true });
  await audit({ user: actor._id, action: "create", entity: "holiday", entityCode: day, changes: { name, market } });
  return { message: `${formatDay(day)} — ${name} added to the holiday calendar (${HOLIDAY_SCOPES.label(market).toLowerCase()})` };
}

export async function deleteHoliday(actor: SessionUser, id: string) {
  const found = await Holiday.findById(id).lean();
  if (!found) throw notFound("Holiday");
  assertHolidayScope(actor, (found.market as HolidayScope) ?? "all");
  const holiday = await Holiday.findByIdAndDelete(id);
  if (!holiday) throw notFound("Holiday");
  await audit({ user: actor._id, action: "delete", entity: "holiday", entityCode: holiday.day, changes: { name: holiday.name } });
}

const HEADERS = ["Date", "Holiday Name"];

export async function holidayTemplate() {
  const year = new Date().getFullYear() + (new Date().getMonth() >= 10 ? 1 : 0);
  return templateXlsx("Holidays", HEADERS, [
    [`${year}-01-26`, "Republic Day"],
    [`${year}-08-15`, "Independence Day"],
    [`${year}-10-02`, "Gandhi Jayanti"],
  ]);
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");
const validDay = (y: number, m: number, d: number) => {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};

/**
 * Reads the date formats people actually type in Excel: real date cells, 2026-01-26,
 * 26-01-2026 / 26/01/2026 (day first, Indian style) and 26 Jan 2026 / 26-Jan-26.
 */
export function parseHolidayDate(raw: string): string | null {
  const s = raw.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(T.*)?$/);
  if (m) return validDay(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
  if (m) return validDay(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  m = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s-,]*(\d{2}|\d{4})$/);
  if (m && MONTHS.includes(m[2].toLowerCase())) return validDay(m[3].length === 2 ? 2000 + +m[3] : +m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  return null;
}

/** Imports a holiday list from .xlsx/.csv (columns: Date, Holiday Name). Existing dates are renamed, not duplicated. */
export async function importHolidays(actor: SessionUser, file: File | null, picked?: string) {
  const market: HolidayScope = HOLIDAY_SCOPES.values.includes(picked as HolidayScope) ? (picked as HolidayScope) : defaultScope(actor);
  assertHolidayScope(actor, market);
  if (!file || !file.size) throw badRequest("Choose a file to upload");
  if (file.size > IMPORT_MAX_BYTES) throw badRequest("File is larger than 5 MB");
  if (!/\.(xlsx|csv)$/i.test(file.name)) throw badRequest("Upload an .xlsx or .csv file");

  const rows = await readSpreadsheet(file);
  if (!rows.length) throw badRequest("No rows found. Use the template: Date, Holiday Name");
  const find = (row: Record<string, string>, names: RegExp) => Object.entries(row).find(([k]) => names.test(k.trim()))?.[1] ?? "";

  const errors: { row: number; reason: string }[] = [];
  const valid = new Map<string, string>();
  rows.forEach((row, i) => {
    const line = i + 2; // header is row 1
    const rawDate = find(row, /^date$/i);
    const name = find(row, /^(holiday( name)?|name|occasion|festival|description)$/i).trim();
    const day = rawDate ? parseHolidayDate(rawDate) : null;
    if (!rawDate) errors.push({ row: line, reason: "Date is missing" });
    else if (!day) errors.push({ row: line, reason: `"${rawDate}" is not a valid date (use 2026-01-26 or 26-01-2026)` });
    else if (!name) errors.push({ row: line, reason: "Holiday name is missing" });
    else if (name.length > 100) errors.push({ row: line, reason: "Holiday name is too long" });
    else if (valid.has(day)) errors.push({ row: line, reason: `${day} appears twice in the file` });
    else valid.set(day, name);
  });

  // A date already used by the other calendar (or by everyone) can't be taken over from here.
  const clashing = await Holiday.find({ day: { $in: [...valid.keys()] }, market: { $ne: market } }).lean();
  for (const h of clashing) {
    errors.push({ row: 0, reason: `${h.day} is already "${h.name}" for ${HOLIDAY_SCOPES.label((h.market as HolidayScope) ?? "all").toLowerCase()}` });
    valid.delete(h.day);
  }
  const existing = new Set(await Holiday.find({ day: { $in: [...valid.keys()] } }).distinct("day"));
  if (valid.size) {
    await Holiday.bulkWrite(
      [...valid].map(([day, name]) => ({
        updateOne: { filter: { day }, update: { $set: { name, market }, $setOnInsert: { createdBy: actor._id } }, upsert: true },
      })),
    );
  }
  const added = [...valid.keys()].filter((d) => !existing.has(d)).length;
  const updated = valid.size - added;
  await audit({ user: actor._id, action: "import", entity: "holiday", entityCode: file.name, changes: { added, updated, errors: errors.length } });
  return { added, updated, errors };
}

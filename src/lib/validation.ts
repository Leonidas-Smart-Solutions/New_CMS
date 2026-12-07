import { z } from "zod";
import { isValidObjectId } from "mongoose";
import { badRequest } from "./errors";
import { MAX_AMOUNT } from "./constants";

/** Treat "" and null from HTML forms as "not provided". */
const blankToUndefined = (v: unknown) => (v === "" || v === null ? undefined : v);

const tooLong = (max: number) => `Keep it under ${max} characters`;
export const optionalText = (max = 500) =>
  z.preprocess(blankToUndefined, z.string({ error: "Enter text" }).trim().max(max, tooLong(max)).optional());
export const requiredText = (label: string, max = 200) =>
  z.string({ error: `${label} is required` }).trim().min(1, `${label} is required`).max(max, tooLong(max));

/** An empty value reads "X is required" rather than "X is invalid". */
export const objectId = (label = "Value") =>
  z.preprocess(blankToUndefined, z.string({ error: `${label} is required` }).refine(isValidObjectId, `${label} is invalid`));
export const optionalObjectId = (label = "Value") => z.preprocess(blankToUndefined, objectId(label).optional());

export const optionalEmail = z.preprocess(
  blankToUndefined,
  z.email("Enter a valid email address").trim().toLowerCase().optional(),
);
/** Optional web link; "example.com" is accepted and saved as "https://example.com". */
export const optionalLink = (message: string) =>
  z.preprocess(
    blankToUndefined,
    z
      .string()
      .trim()
      .max(500, message)
      .transform((v) => (/^https?:\/\//i.test(v) ? v : `https://${v}`))
      .pipe(z.url({ protocol: /^https?$/, hostname: /^([\w-]+\.)+[a-z]{2,}$/i, error: message }))
      .optional(),
  );
export const optionalUrl = optionalLink("Enter a valid website");
export { MAX_AMOUNT };
export const optionalNumber = z.preprocess(
  blankToUndefined,
  z.coerce
    .number("Enter a number")
    .refine(Number.isFinite, "Enter a number")
    .refine((n) => n >= 0, "Must be zero or more")
    .refine((n) => n <= MAX_AMOUNT, "That amount looks too large")
    .optional(),
);

/** "YYYY-MM-DD" that is a real calendar date (rejects 2026-02-31). */
export const dayString = (label = "Date") =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, `${label} is invalid`)
    .refine((s) => {
      const [y, m, d] = s.split("-").map(Number);
      const date = new Date(Date.UTC(y, m - 1, d));
      return y >= 2000 && y <= 2100 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
    }, `${label} is invalid`);

/** Any date string the browser sends (ISO or datetime-local) → Date. */
export const dateTime = (label = "Date") =>
  z.coerce
    .date({ error: `${label} is required` })
    .refine((d) => !Number.isNaN(d.getTime()), `${label} is invalid`)
    .refine((d) => d.getUTCFullYear() >= 2000 && d.getUTCFullYear() <= 2100, `${label} is invalid`);
export const optionalDate = z.preprocess(
  blankToUndefined,
  z.coerce
    .date({ error: "Date is invalid" })
    .refine((d) => !Number.isNaN(d.getTime()), "Date is invalid")
    .refine((d) => d.getUTCFullYear() >= 2000 && d.getUTCFullYear() <= 2100, "Choose a date between 2000 and 2100")
    .optional(),
);
/** Something that already happened (a logged call, a meeting) — a minute of clock drift is allowed. */
export const pastDateTime = (label = "Date") => dateTime(label).refine((d) => d.getTime() <= Date.now() + 60_000, `${label} can't be in the future`);
export const futureDateTime = (label = "Date", maxDaysAhead?: number) =>
  dateTime(label)
    .refine((d) => d.getTime() > Date.now() - 60_000, "Choose a future date and time")
    .refine(
      (d) => !maxDaysAhead || d.getTime() <= Date.now() + maxDaysAhead * 86_400_000,
      `Choose a date within the next ${maxDaysAhead && maxDaysAhead >= 365 ? "12 months" : `${maxDaysAhead} days`}`,
    );

/**
 * Phone numbers are stored as digits including the country code (shown as "+<digits>").
 *  - Starting with "+" or "00" → the country code is already there, kept as typed (any country).
 *  - Domestic (the default): Indian shortcuts — "098765 43210" / "98765 43210" → "919876543210".
 *  - International: kept exactly as typed, so a US "1 415 555 2671" never gets India's 91 put in front.
 */
export function normalizePhone(raw: string, market: "domestic" | "international" = "domestic") {
  const text = raw.trim();
  let digits = text.replace(/\D/g, "");
  if (text.startsWith("+")) return digits;
  if (digits.startsWith("00")) return digits.slice(2);
  if (market === "international") return digits;
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  return digits;
}

/** 7–15 digits: the international (E.164) range, so numbers from any country fit. */
const PHONE_DIGITS = (v: string) => {
  const n = v.replace(/\D/g, "").replace(/^00/, "").length;
  return n >= 7 && n <= 15;
};
const PHONE_MESSAGE = "Enter a valid phone number — for international numbers include the country code, e.g. +44 7911 123456";

/**
 * A contact number as typed (validated, not yet normalised). Leads and clients normalise it with
 * their market (normalizePhone(value, market)), so international numbers keep their own country code.
 */
export const phoneInput = z
  .string({ error: "Contact number is required" })
  .trim()
  .min(1, "Contact number is required")
  .refine((v) => !/[^\d\s+().-]/.test(v), "Use digits only, e.g. 98765 43210 or +44 7911 123456")
  .refine(PHONE_DIGITS, PHONE_MESSAGE);

/** Same checks, normalised with the domestic (Indian) shortcuts. */
export const phone = phoneInput.transform((v) => normalizePhone(v));

/** Same rules as `phone`, but may be left empty (employee profile). */
export const optionalPhone = z.preprocess(
  blankToUndefined,
  z
    .string()
    .trim()
    .refine((v) => !/[^\d\s+().-]/.test(v), "Use digits only, e.g. 98765 43210 or +44 7911 123456")
    .refine(PHONE_DIGITS, PHONE_MESSAGE)
    .transform((v) => normalizePhone(v))
    .optional(),
);

export const password = z
  .string()
  .min(8, "Use at least 8 characters")
  .regex(/[A-Za-z]/, "Include at least one letter")
  .regex(/\d/, "Include at least one number");

/** Validates `data` against `schema`, throwing a 400 with per-field messages. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join(".") || "_";
    fields[key] ??= issue.message;
  }
  throw badRequest(Object.values(fields)[0] ?? "Please check the form", fields);
}

/** First name for greetings; falls back to the part before "@" if an email was saved as the name. */
export function firstName(name: string) {
  const base = name.includes("@") ? name.split("@")[0].replace(/[._-]+/g, " ") : name;
  const first = base.trim().split(/\s+/)[0] ?? "";
  return first ? first[0].toUpperCase() + first.slice(1) : name;
}

/** A person's name — rejects emails or bare numbers typed into a name field. */
export const nameField = (label = "Name", max = 100) =>
  requiredText(label, max)
    .refine((v) => !v.includes("@"), "Enter the person's name, not their email")
    .refine((v) => /\p{L}/u.test(v), "Enter a name, not just numbers");
export const personName = nameField("Name");

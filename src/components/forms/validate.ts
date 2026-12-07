import type { FieldConfig } from "./types";

/**
 * Client-side checks that mirror the server rules, so users see every problem at once
 * before submitting. The server still validates everything — this is only for speed and clarity.
 */
type Values = Record<string, unknown>;

const matches = (rule: { field: string; equals: string | string[] }, values: Values) =>
  ([] as string[]).concat(rule.equals).includes(String(values[rule.field] ?? ""));

export const isVisible = (field: FieldConfig, values: Values) => {
  if (!field.showIf) return true;
  return matches(field.showIf, values) && (!field.showIf.and || matches(field.showIf.and, values));
};

const CHOICE_TYPES = new Set(["select", "search-select", "multiselect"]);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const URL_LIKE = /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(:\d+)?(\/\S*)?$/i;

const isEmpty = (v: unknown) => v == null || v === "" || v === false || (Array.isArray(v) && v.length === 0);

/** "2026-02-31" is not a real date even though the browser may let it through. */
const realDay = (text: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (!m) return true;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};

/** Comparable value for `after`: numbers as numbers, dates/datetimes as time. */
const comparable = (field: FieldConfig, v: unknown) => {
  if (isEmpty(v)) return null;
  if (field.type === "number") return Number(v);
  const t = new Date(String(v)).getTime();
  return Number.isNaN(t) ? null : t;
};

/** `requiredWhen` → is the other field's current value one that makes this field required? */
const conditionallyRequired = (field: FieldConfig, values: Values) => {
  const rule = field.requiredWhen;
  if (!rule) return false;
  const hit = ([] as string[]).concat(rule.equals).includes(String(values[rule.field] ?? ""));
  return rule.not ? !hit : hit;
};

export function validateField(field: FieldConfig, value: unknown, values: Values = {}): string | undefined {
  if (isEmpty(value)) {
    if (conditionallyRequired(field, values)) return field.requiredWhen?.message ?? `${field.label} is required`;
    if (!field.required) return undefined;
    return CHOICE_TYPES.has(field.type ?? "") ? `Please choose ${field.label.toLowerCase()}` : `${field.label} is required`;
  }
  const text = typeof value === "string" ? value.trim() : "";
  if (typeof value === "string" && field.required && !text && field.type !== "password") return `${field.label} is required`;

  switch (field.type) {
    case "email":
      if (!EMAIL.test(text)) return "Enter a valid email address";
      break;
    case "url":
      if (!URL_LIKE.test(text)) return "Enter a valid link, e.g. https://meet.google.com/abc-defg-hij";
      break;
    case "tel": {
      const digits = text.replace(/\D/g, "");
      if (/[^\d\s+().-]/.test(text)) return "Use digits only, e.g. 98765 43210 or +44 7911 123456";
      // 7–15 digits (the international range); "00" in front is the international dialling prefix.
      const count = digits.replace(/^00/, "").length;
      if (text && (count < 7 || count > 15)) return "Enter a valid phone number — for international numbers include the country code";
      break;
    }
    case "number": {
      const n = Number(value);
      if (text === "" && typeof value === "string") return `${field.label} is required`;
      if (Number.isNaN(n) || !Number.isFinite(n)) return "Enter a number";
      const min = field.min ?? 0;
      if (n < min) return min === 0 ? "Must be zero or more" : `Must be at least ${min}`;
      if (field.max != null && n > field.max) return `Must be ${field.max.toLocaleString("en-IN")} or less`;
      if (field.integer && !Number.isInteger(n)) return "Enter a whole number";
      break;
    }
    case "date":
    case "datetime": {
      const d = new Date(text);
      if (Number.isNaN(d.getTime()) || !realDay(text)) return `${field.label} is invalid`;
      if (field.future && d.getTime() < Date.now() - 60_000) return "Choose a future date and time";
      if (field.notFuture && d.getTime() > Date.now() + (field.type === "date" ? 86_400_000 : 60_000)) return "Can't be in the future";
      if (field.maxDaysAhead && d.getTime() > Date.now() + field.maxDaysAhead * 86_400_000) {
        return `Choose a date within the next ${field.maxDaysAhead >= 365 ? "12 months" : `${field.maxDaysAhead} days`}`;
      }
      break;
    }
    case "password":
      if (field.strongPassword) {
        const p = String(value);
        if (p.length < 8) return "Use at least 8 characters";
        if (!/[A-Za-z]/.test(p)) return "Include at least one letter";
        if (!/\d/.test(p)) return "Include at least one number";
      }
      break;
  }
  if (field.personName) {
    if (text.includes("@")) return "Enter the person's name, not their email";
    if (!/\p{L}/u.test(text)) return "Enter a name, not just numbers";
  }
  if (field.minLength && text && text.length < field.minLength) return `Enter at least ${field.minLength} characters`;
  if (field.maxLength && text.length > field.maxLength) return `Keep it under ${field.maxLength} characters`;
  if (field.pattern && text && !new RegExp(field.pattern).test(text)) return field.patternMessage ?? `${field.label} is invalid`;
  if (field.sameAs && value !== values[field.sameAs.field]) return field.sameAs.message;
  if (field.after) {
    const a = comparable(field, value);
    const b = comparable(field, values[field.after.field]);
    if (a != null && b != null && (field.after.orEqual ? a < b : a <= b)) return field.after.message;
  }
  return undefined;
}

/** Errors for every visible field, keyed by field name (empty object = valid). */
export function validateForm(fields: FieldConfig[], values: Values) {
  const errors: Record<string, string> = {};
  for (const f of fields) {
    if (!isVisible(f, values)) continue;
    const error = validateField(f, values[f.name], values);
    if (error) errors[f.name] = error;
  }
  return errors;
}

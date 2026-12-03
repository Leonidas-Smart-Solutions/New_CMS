import "server-only";
import { cache } from "react";
import { connectDB } from "@/lib/db";
import { z } from "zod";
import type { SessionUser } from "@/lib/auth";
import { SETTING_LISTS, type SettingListKey } from "@/lib/constants";
import { badRequest } from "@/lib/errors";
import { parse } from "@/lib/validation";
import { Setting } from "@/models";
import { audit } from "./audit.service";

export type SettingLists = Record<SettingListKey, string[]>;

const isListKey = (key: string): key is SettingListKey => key in SETTING_LISTS;

/** All admin-editable dropdown lists, falling back to the defaults until an admin edits them. */
export async function getSettingLists(): Promise<SettingLists> {
  const saved = await Setting.find({ key: { $in: Object.keys(SETTING_LISTS) } }).lean();
  const byKey = new Map(saved.map((s) => [s.key, s.values as string[]]));
  return Object.fromEntries(
    (Object.keys(SETTING_LISTS) as SettingListKey[]).map((key) => [key, byKey.get(key) ?? [...SETTING_LISTS[key].defaults]]),
  ) as SettingLists;
}

export async function getSettingList(key: SettingListKey) {
  return (await getSettingLists())[key];
}

const listSchema = z.object({
  values: z
    .array(z.string().trim().min(1, "Values can't be empty").max(100, "Keep each value under 100 characters"))
    .min(1, "Keep at least one value")
    .transform((list) => [...new Set(list)]),
});

export async function updateSettingList(user: SessionUser, key: string, body: unknown) {
  if (!isListKey(key)) throw badRequest("Unknown setting");
  const { values } = parse(listSchema, body);
  const before = await getSettingList(key);
  await Setting.updateOne({ key }, { values }, { upsert: true });
  await audit({ user: user._id, action: "update", entity: "setting", entityCode: key, changes: { values: { from: before, to: values } } });
  return values;
}

/** Ensures a submitted value exists in its settings list (e.g. lead source). */
export async function assertInList(key: SettingListKey, value: string | undefined, field: string) {
  if (!value) return;
  const list = await getSettingList(key);
  if (!list.includes(value)) throw badRequest(`Choose a valid ${SETTING_LISTS[key].label.toLowerCase().replace(/s$/, "")}`, { [field]: "Not in the list" });
}

// ---------------------------------------------------------------- Company profile (sidebar / login branding)

export type CompanyProfile = { name: string; tagline: string };
const COMPANY_KEY = "company_profile";
const DEFAULT_COMPANY: CompanyProfile = { name: process.env.NEXT_PUBLIC_APP_NAME || "CRM Portal", tagline: "Sales & HR workspace" };

/** Name and tagline shown in the sidebar, login page and browser tab. Loaded once per request. */
export const getCompanyProfile = cache(async (): Promise<CompanyProfile> => {
  try {
    await connectDB();
    const saved = await Setting.findOne({ key: COMPANY_KEY }).lean();
    return { ...DEFAULT_COMPANY, ...((saved?.values as Partial<CompanyProfile>) ?? {}) };
  } catch {
    return DEFAULT_COMPANY; // never block a page on branding
  }
});

const companySchema = z.object({
  name: z.string({ error: "Company name is required" }).trim().min(1, "Company name is required").max(40, "Keep it under 40 characters"),
  tagline: z.string().trim().max(60, "Keep it under 60 characters").default(""),
});

export async function saveCompanyProfile(user: SessionUser, body: unknown) {
  const profile = parse(companySchema, body);
  const before = await getCompanyProfile();
  await Setting.updateOne({ key: COMPANY_KEY }, { values: profile }, { upsert: true });
  await audit({ user: user._id, action: "update", entity: "setting", entityCode: COMPANY_KEY, changes: { name: { from: before.name, to: profile.name }, tagline: { from: before.tagline, to: profile.tagline } } });
}

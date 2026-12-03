import "server-only";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { badRequest, conflict, forbidden, tooMany } from "@/lib/errors";
import { safeEqual } from "@/lib/security";
import { signSession } from "@/lib/session";
import { parse, password, personName } from "@/lib/validation";
import { LoginAttempt, Setting, User, nextCode } from "@/models";
import { audit } from "./audit.service";
import { hashPassword } from "./auth.service";

/**
 * First-run setup from the browser: on a brand-new, empty database, create the first Admin.
 *
 * Safety:
 *  - Only works while there are no users at all; afterwards it is switched off for good.
 *  - Needs the setup key: SETUP_KEY, or CRON_SECRET when SETUP_KEY isn't set — a value only the person
 *    who configured the server knows, so whoever finds a fresh deployment first can't claim it.
 *  - A one-time lock document means two simultaneous submissions can't create two admins.
 *  - Wrong keys are throttled per IP.
 */

const LOCK_KEY = "setup_completed";
const MAX_TRIES = 10;

const setupKey = () => process.env.SETUP_KEY || process.env.CRON_SECRET || "";

/** True while the database has no users (and so needs its first Admin). */
export async function needsSetup() {
  await connectDB();
  return !(await User.exists({}));
}

/** Whether the server has a setup key configured (the page explains how to add one if not). */
export const setupKeyConfigured = () => setupKey().length >= 8;

const setupSchema = z
  .object({
    setupKey: z.string({ error: "Enter the setup key" }).min(1, "Enter the setup key"),
    companyName: z.string().trim().max(40, "Keep it under 40 characters").optional(),
    name: personName,
    email: z.email("Enter a valid email address").trim().toLowerCase(),
    password,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords don't match" });

export async function createFirstAdmin(body: unknown, ip = "unknown") {
  if (!(await needsSetup())) throw conflict("Setup is already complete — sign in instead");
  if (!setupKeyConfigured()) throw forbidden("Set SETUP_KEY (or CRON_SECRET) on the server first, then redeploy");

  const tries = `setup:${ip}`;
  if ((await LoginAttempt.countDocuments({ key: tries })) >= MAX_TRIES) throw tooMany("Too many attempts. Try again in 15 minutes");

  const input = parse(setupSchema, body);
  if (!safeEqual(input.setupKey, setupKey())) {
    await LoginAttempt.create({ key: tries });
    throw badRequest("The setup key is not correct", { setupKey: "Not correct — use the CRON_SECRET value from your hosting settings" });
  }

  // One-time lock: a second simultaneous request hits the unique key and stops here.
  try {
    await Setting.create({ key: LOCK_KEY, values: { at: new Date().toISOString(), by: input.email } });
  } catch {
    throw conflict("Setup is already complete — sign in instead");
  }

  let admin;
  try {
    admin = await User.create({
      employeeCode: await nextCode("employee", "EMP", undefined, 4),
      name: input.name,
      email: input.email,
      role: "admin",
      workMarket: "both",
      passwordHash: await hashPassword(input.password),
      lastLoginAt: new Date(),
    });
  } catch (error) {
    // Release the lock so setup can be retried.
    await Setting.deleteOne({ key: LOCK_KEY });
    throw error;
  }
  if (input.companyName) {
    await Setting.updateOne({ key: "company_profile" }, { $set: { values: { name: input.companyName, tagline: "Sales & HR workspace" } } }, { upsert: true });
  }
  await LoginAttempt.deleteMany({ key: tries });
  await audit({ user: admin._id, action: "create", entity: "user", entityId: admin._id, entityCode: admin.employeeCode, changes: { setup: "first admin" } });

  // Signed straight in.
  return signSession({ sub: String(admin._id), role: admin.role, ver: 0 });
}

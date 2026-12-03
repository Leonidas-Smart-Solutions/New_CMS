import "server-only";
import bcrypt from "bcryptjs";
import { z } from "zod";
import type { SessionUser } from "@/lib/auth";
import { LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_MINUTES } from "@/lib/constants";
import { LOGIN_MAX_PER_IP } from "@/lib/security";
import { badRequest, forbidden, tooMany, unauthorized } from "@/lib/errors";
import { password, parse } from "@/lib/validation";
import { signSession } from "@/lib/session";
import { LoginAttempt, User } from "@/models";
import { audit } from "./audit.service";

export const hashPassword = (plain: string) => bcrypt.hash(plain, 12);

const loginSchema = z.object({
  email: z.email("Enter a valid email address").trim().toLowerCase(),
  password: z.string().min(1, "Enter your password"),
});

/** Compared against when the email doesn't exist, so a wrong email takes as long as a wrong password. */
const DUMMY_HASH = "$2b$12$Yacb4k07nmMo0ciuVCyxG.G6iFLdqvOYQMkPS3DuMi4frJhBlBHpC";

/**
 * Application Flows §B1. Returns a signed session token on success.
 * Throttled per email (stops guessing one account) and per IP (stops spraying many accounts);
 * both counters live in MongoDB so they hold across server instances.
 */
export async function login(body: unknown, ip = "unknown") {
  const { email, password: plain } = parse(loginSchema, body);
  const key = `email:${email}`;
  const ipKey = `ip:${ip}`;

  const [byEmail, byIp] = await Promise.all([LoginAttempt.countDocuments({ key }), LoginAttempt.countDocuments({ key: ipKey })]);
  if (byEmail >= LOGIN_MAX_ATTEMPTS || byIp >= LOGIN_MAX_PER_IP) {
    throw tooMany(`Too many attempts. Try again in ${LOGIN_WINDOW_MINUTES} minutes`);
  }

  const user = await User.findOne({ email }).select("+passwordHash");
  const valid = await bcrypt.compare(plain, user?.passwordHash ?? DUMMY_HASH);
  // Same message for unknown email and wrong password, so valid emails can't be discovered.
  if (!user || !valid) {
    await LoginAttempt.insertMany([{ key }, { key: ipKey }]);
    throw unauthorized("Invalid email or password");
  }
  if (!user.isActive) throw forbidden("Your account is disabled. Contact your Admin");

  await LoginAttempt.deleteMany({ key });
  user.lastLoginAt = new Date();
  await user.save();
  await audit({ user: user._id, action: "login", entity: "user", entityId: user._id, entityCode: user.employeeCode });

  return signSession({ sub: String(user._id), role: user.role, ver: user.sessionVersion ?? 0 });
}

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: password,
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords don't match" })
  .refine((v) => v.newPassword !== v.currentPassword, { path: ["newPassword"], message: "Choose a different password" });

/** Application Flows §B3. */
export async function changePassword(sessionUser: SessionUser, body: unknown) {
  const input = parse(changePasswordSchema, body);
  const user = await User.findById(sessionUser._id).select("+passwordHash");
  if (!user || !(await bcrypt.compare(input.currentPassword, user.passwordHash))) {
    throw badRequest("Current password is incorrect", { currentPassword: "Current password is incorrect" });
  }
  user.passwordHash = await hashPassword(input.newPassword);
  user.mustChangePassword = false;
  // Signs out every other session (e.g. a stolen or forgotten one); this one gets a fresh token.
  user.sessionVersion = (user.sessionVersion ?? 0) + 1;
  await user.save();
  await audit({ user: user._id, action: "update", entity: "user", entityId: user._id, entityCode: user.employeeCode, changes: { password: "changed" } });
  return signSession({ sub: String(user._id), role: user.role, ver: user.sessionVersion });
}

import { cookies } from "next/headers";
import { readJson, route } from "@/lib/api";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";
import { changePassword } from "@/services/auth.service";

/** Changing the password signs out every other session; this browser gets a new session cookie. */
export const POST = route({}, async ({ req, user }) => {
  const token = await changePassword(user, await readJson(req));
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions);
  return { ok: true };
});

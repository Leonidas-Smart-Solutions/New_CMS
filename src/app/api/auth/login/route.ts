import { cookies } from "next/headers";
import { publicRoute, readJson } from "@/lib/api";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";
import { clientIp } from "@/lib/security";
import { login } from "@/services/auth.service";

export const POST = publicRoute(async (req) => {
  const token = await login(await readJson(req), clientIp(req));
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions);
  return { ok: true };
});

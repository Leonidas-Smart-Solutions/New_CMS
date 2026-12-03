import { cookies } from "next/headers";
import { publicRoute, readJson } from "@/lib/api";
import { clientIp } from "@/lib/security";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";
import { createFirstAdmin } from "@/services/setup.service";

/** First-run setup: creates the first Admin on an empty database (needs the setup key), then signs them in. */
export const POST = publicRoute(async (req) => {
  const token = await createFirstAdmin(await readJson(req), clientIp(req));
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions);
  return { redirect: "/employees" };
});

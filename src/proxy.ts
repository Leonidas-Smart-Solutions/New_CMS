import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

/**
 * Optimistic gate in front of every request: no valid session → login page (or 401 for APIs).
 * The real authorization (role + record scope) still happens in each route/service.
 */
const PUBLIC_PATHS = ["/login", "/setup", "/api/setup", "/api/auth/login", "/api/cron/", "/api/health"];

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * CSRF guard: a state-changing API call must come from our own pages. Browsers always send Origin
 * (or at least Referer) on cross-site POSTs, so a request from another site is refused even though
 * the session cookie would ride along. Server-to-server callers (cron) send neither and use a secret.
 */
function crossSite(req: NextRequest) {
  if (!UNSAFE_METHODS.has(req.method)) return false;
  const source = req.headers.get("origin") ?? req.headers.get("referer");
  if (!source) return false;
  try {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    return new URL(source).host !== host;
  } catch {
    return true;
  }
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/api/") && crossSite(req)) {
    return NextResponse.json({ error: { code: "FORBIDDEN", message: "Cross-site request blocked" } }, { status: 403 });
  }
  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p))) return NextResponse.next();

  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (session) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Please sign in to continue" } }, { status: 401 });
  }
  const login = new URL("/login", req.url);
  if (pathname !== "/") login.searchParams.set("next", pathname + req.nextUrl.search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|ico)$).*)"],
};

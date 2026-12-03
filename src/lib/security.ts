import "server-only";
import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

/**
 * Small security helpers shared by the API wrapper, login and cron.
 */

/** Largest JSON body an API accepts (forms are a few KB; this stops memory-exhaustion attempts). */
export const MAX_JSON_BYTES = 1024 * 1024;

/** Best-effort client IP behind Vercel / a load balancer (first hop of X-Forwarded-For). */
export function clientIp(req: NextRequest | Request) {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || req.headers.get("x-real-ip") || "unknown";
}

/** Constant-time string comparison (secrets, tokens) so response timing doesn't leak how much matched. */
export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Fixed-window request counter kept in memory per server instance. It smooths out abuse (scripts
 * hammering the API, runaway browser tabs) without a database round trip. On serverless each
 * instance counts separately, so limits are per instance — logins use the shared DB counter instead.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();
let lastSweep = 0;

export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  if (now - lastSweep > 60_000) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    lastSweep = now;
  }
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfter: 0 };
  }
  bucket.count += 1;
  return bucket.count > limit ? { ok: false, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) } : { ok: true, retryAfter: 0 };
}

/** Failed logins allowed from one IP address per login window (an office shares one IP, so it's generous). */
export const LOGIN_MAX_PER_IP = 30;

/** Requests per minute per signed-in user: generous for people, tight enough to stop scripts. */
export const API_LIMITS = { read: 600, write: 120 } as const;

/** Spreadsheet formula injection: a cell starting with = + - @ (or tab/CR) runs as a formula in Excel. */
export function neutralizeFormula(value: string) {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

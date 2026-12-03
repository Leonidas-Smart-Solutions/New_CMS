import "server-only";
import type { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "./db";
import { getCurrentUser, type SessionUser } from "./auth";
import { can, type Permission } from "./permissions";
import { AppError, forbidden, tooLarge, tooMany, unauthorized } from "./errors";
import { API_LIMITS, MAX_JSON_BYTES, rateLimit } from "./security";

/**
 * Wraps every API route: connects to the DB, checks sign-in and permission, and turns
 * thrown errors into a consistent JSON shape: { error: { code, message, fields? } }.
 * Successful results are returned as { data }.
 */
type Context<P> = { req: NextRequest; user: SessionUser; params: P };
type RouteArgs<P> = [req: NextRequest, ctx: { params: Promise<P> }];

export function route<P = Record<string, string>>(
  options: { permission?: Permission },
  run: (ctx: Context<P>) => Promise<unknown>,
) {
  return publicRoute<P>(async (req, params) => {
    const user = await getCurrentUser();
    if (!user) throw unauthorized();
    // Per-user throttle (reads and writes counted separately).
    const write = req.method !== "GET" && req.method !== "HEAD";
    const limit = rateLimit(`${write ? "w" : "r"}:${user.id}`, write ? API_LIMITS.write : API_LIMITS.read, 60_000);
    if (!limit.ok) throw tooMany(`Too many requests — wait ${limit.retryAfter} seconds and try again`);
    if (options.permission && !can(user, options.permission)) throw forbidden();
    return run({ req, user, params });
  });
}

/** Same error handling, without the sign-in check (login, cron). */
export function publicRoute<P = Record<string, string>>(run: (req: NextRequest, params: P) => Promise<unknown>) {
  return async (...[req, ctx]: RouteArgs<P>) => {
    try {
      await connectDB();
      const result = await run(req, (await ctx?.params) ?? ({} as P));
      return result instanceof Response ? result : Response.json({ data: result ?? null });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** Request body as JSON ({} when empty or invalid). Bodies over MAX_JSON_BYTES are refused. */
export async function readJson(req: NextRequest): Promise<unknown> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_JSON_BYTES) throw tooLarge();
  let text: string;
  try {
    text = await req.text();
  } catch {
    return {};
  }
  if (text.length > MAX_JSON_BYTES) throw tooLarge();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}

/** Multipart form (file uploads), refusing anything larger than `maxBytes` before reading it into memory. */
export async function readForm(req: NextRequest, maxBytes: number) {
  const length = Number(req.headers.get("content-length") ?? 0);
  // Multipart adds a little overhead around the file itself.
  if (!length || length > maxBytes + 64 * 1024) throw tooLarge(`Upload is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`);
  return req.formData();
}

/** URL query string as a plain object (repeated keys become arrays). */
export function readQuery(req: NextRequest) {
  const out: Record<string, string | string[]> = {};
  req.nextUrl.searchParams.forEach((value, key) => {
    const prev = out[key];
    out[key] = prev === undefined ? value : ([] as string[]).concat(prev, value);
  });
  return out;
}

function errorResponse(error: unknown) {
  if (error instanceof AppError) {
    return Response.json(
      { error: { code: error.code, message: error.message, fields: error.fields } },
      { status: error.status },
    );
  }
  if ((error as { code?: number })?.code === 11000) {
    return Response.json({ error: { code: "CONFLICT", message: "This record already exists" } }, { status: 409 });
  }
  if (error instanceof SyntaxError || error instanceof mongoose.Error.ValidationError) {
    return Response.json({ error: { code: "BAD_REQUEST", message: "Some values are not valid" } }, { status: 400 });
  }
  if (error instanceof mongoose.Error.CastError) {
    return Response.json({ error: { code: "NOT_FOUND", message: "Record not found" } }, { status: 404 });
  }
  console.error("[api] unexpected error", error);
  return Response.json(
    { error: { code: "SERVER_ERROR", message: "Something went wrong. Please try again." } },
    { status: 500 },
  );
}

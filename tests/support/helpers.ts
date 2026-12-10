import { Types } from "mongoose";
import type { SessionUser } from "@/lib/auth";

/** A signed-in user for service calls; override what the test is about. */
export function makeUser(overrides: Partial<SessionUser> = {}): SessionUser {
  const _id = overrides._id ?? new Types.ObjectId();
  return {
    _id,
    id: String(_id),
    name: "Test User",
    email: "test@example.com",
    role: "bdr",
    roleName: "BDR",
    permissions: [],
    scope: "own",
    team: null,
    workMarket: "domestic",
    markets: ["domestic"],
    calendar: "domestic",
    mustChangePassword: false,
    ...overrides,
  } as SessionUser;
}

/** A Mongoose-like query: every chain method returns itself, lean()/await resolve to `result`. */
export function query<T>(result: T) {
  const q: Record<string, unknown> = {};
  for (const m of ["sort", "limit", "populate", "select", "skip"]) q[m] = () => q;
  q.lean = () => Promise.resolve(result);
  q.then = (ok: (v: T) => unknown, fail?: (e: unknown) => unknown) => Promise.resolve(result).then(ok, fail);
  return q;
}

/** A browser-style uploaded file. */
export const file = (name: string, bytes = 1024) => new File([new Uint8Array(bytes)], name);

export function form(entries: Record<string, string | File>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.append(k, v);
  return f;
}

/** Awaits a promise that should fail with an AppError; returns { status, message }. */
export async function failure(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return { status: (e as { status?: number }).status, message: (e as Error).message };
  }
  throw new Error("Expected the call to fail, but it succeeded");
}

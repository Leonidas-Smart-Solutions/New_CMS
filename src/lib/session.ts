import { SignJWT, jwtVerify } from "jose";
import { SESSION_HOURS } from "./constants";

/**
 * Stateless JWT session in an httpOnly cookie. No framework or host lock-in:
 * works in proxy.ts, route handlers and server components on any Node host.
 */
export const SESSION_COOKIE = "crm_session";

/** `ver` must match the user's sessionVersion, so old sessions die on password change / deactivation. */
export type SessionPayload = { sub: string; role: string; ver?: number };

function secretKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be set and at least 32 characters long");
  return new TextEncoder().encode(secret);
}

export async function signSession(payload: SessionPayload) {
  return new SignJWT({ role: payload.role, ver: payload.ver ?? 0 })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(secretKey());
}

export async function verifySession(token?: string): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    return { sub: payload.sub as string, role: payload.role as string, ver: Number(payload.ver ?? 0) };
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_HOURS * 3600,
};

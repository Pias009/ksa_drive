// JWT session token helpers. Edge-safe (used by proxy.ts too), no DB access here.
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "otg_session";
/** Sessions last a year and are renewed while the person keeps using the app, so nobody has to log in again. */
export const SESSION_DAYS = 365;
/** Re-issue the cookie (another full SESSION_DAYS) once the token is older than this. */
const REFRESH_AFTER_S = 24 * 60 * 60;

export type Role = "PASSENGER" | "DRIVER" | "ADMIN" | "SUPER_ADMIN";
export type SessionPayload = { sub: string; role: Role };
export type VerifiedSession = SessionPayload & { iat: number };

const key = () => new TextEncoder().encode(process.env.AUTH_SECRET || "dev-secret-change-me");

export async function signSession(payload: SessionPayload) {
  return new SignJWT({ role: payload.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(key());
}

export async function verifySession(token: string | undefined): Promise<VerifiedSession | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    if (!payload.sub || typeof payload.role !== "string") return null;
    return { sub: payload.sub, role: payload.role as Role, iat: payload.iat ?? 0 };
  } catch {
    return null;
  }
}

/** Cookie settings for the session token (shared by login and the proxy's renewal). */
export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  };
}

/** True when the token is old enough to be renewed on this request. */
export function needsRefresh(session: VerifiedSession) {
  return Date.now() / 1000 - session.iat > REFRESH_AFTER_S;
}

export function homeFor(role: Role) {
  if (role === "DRIVER") return "/driver";
  if (role === "ADMIN" || role === "SUPER_ADMIN") return "/admin";
  return "/ride";
}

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

/**
 * Session signing key. Uses AUTH_SECRET when it is set to a strong value (generate one with:
 * openssl rand -base64 48). Otherwise it is derived from DATABASE_URL, which is already secret and always
 * set, so the site works without extra setup. Never fall back to a value written in the code: anyone who
 * reads it could forge an admin session. Note: changing the DB password then logs everyone out once.
 */
let cachedKey: Promise<Uint8Array> | null = null;
const key = () => (cachedKey ??= deriveKey());

async function deriveKey(): Promise<Uint8Array> {
  const s = process.env.AUTH_SECRET ?? "";
  if (s.length >= 32 && !/change|secret|example/i.test(s)) return new TextEncoder().encode(s);

  const db = process.env.DATABASE_URL ?? "";
  if (db) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`otg-session-key:${db}`));
    return new Uint8Array(digest);
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("Server is missing DATABASE_URL / AUTH_SECRET.");
  }
  return new TextEncoder().encode("dev-only-secret-not-for-production");
}

export async function signSession(payload: SessionPayload) {
  return new SignJWT({ role: payload.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(await key());
}

export async function verifySession(token: string | undefined): Promise<VerifiedSession | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, await key());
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

/** Who may open which part of the app. Shared by proxy.ts, the pages and the login redirect. */
export const ROUTE_RULES: { prefix: string; roles: Role[] }[] = [
  { prefix: "/dev", roles: ["SUPER_ADMIN"] },
  { prefix: "/admin", roles: ["ADMIN", "SUPER_ADMIN"] },
  { prefix: "/driver", roles: ["DRIVER", "ADMIN", "SUPER_ADMIN"] },
  { prefix: "/ride", roles: ["PASSENGER", "ADMIN", "SUPER_ADMIN"] },
  { prefix: "/profile", roles: ["PASSENGER", "ADMIN", "SUPER_ADMIN"] },
  { prefix: "/onboarding", roles: ["PASSENGER", "DRIVER", "ADMIN", "SUPER_ADMIN"] },
];

export function ruleFor(pathname: string) {
  return ROUTE_RULES.find((r) => pathname === r.prefix || pathname.startsWith(r.prefix + "/"));
}

/** A same-site path (no "//host" or "https://" tricks), or "" when it isn't one. */
export function safePath(next: string | null | undefined) {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "";
}

/** Where to send this role after login / when the session is fixed: `next` if they may open it, else their home. */
export function landingFor(role: Role, next?: string | null) {
  const path = safePath(next);
  // never land back on the home/login/sign-up screens once logged in
  if (!path || /^\/(login|join|auth|forgot-password)?(\/|\?|$)/.test(path)) return homeFor(role);
  const rule = ruleFor(path.split("?")[0]);
  return !rule || rule.roles.includes(role) ? path : homeFor(role);
}

export function homeFor(role: Role) {
  if (role === "DRIVER") return "/driver";
  if (role === "ADMIN" || role === "SUPER_ADMIN") return "/admin";
  return "/ride";
}

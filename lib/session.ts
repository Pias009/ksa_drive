// JWT session token helpers. Edge-safe (used by proxy.ts too), no DB access here.
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "otg_session";
export const SESSION_DAYS = 30;

export type Role = "PASSENGER" | "DRIVER" | "ADMIN" | "SUPER_ADMIN";
export type SessionPayload = { sub: string; role: Role };

const key = () => new TextEncoder().encode(process.env.AUTH_SECRET || "dev-secret-change-me");

export async function signSession(payload: SessionPayload) {
  return new SignJWT({ role: payload.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(key());
}

export async function verifySession(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    if (!payload.sub || typeof payload.role !== "string") return null;
    return { sub: payload.sub, role: payload.role as Role };
  } catch {
    return null;
  }
}

export function homeFor(role: Role) {
  if (role === "DRIVER") return "/driver";
  if (role === "ADMIN" || role === "SUPER_ADMIN") return "/admin";
  return "/ride";
}

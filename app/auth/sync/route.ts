import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { SESSION_COOKIE, landingFor, sessionCookieOptions, signSession, verifySession, type Role } from "@/lib/session";

/**
 * Brings the session cookie in line with the database, then redirects. Pages send people here (requireUser) when the
 * cookie is valid but no longer matches the account:
 * - account gone / not active → cookie cleared → /login (no redirect loops, they can log in or sign up again)
 * - role changed by an admin → cookie re-issued with the real role → `next` if allowed, else their home
 */
export async function GET(request: NextRequest) {
  const next = request.nextUrl.searchParams.get("next");
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  const user = session ? await db.user.findUnique({ where: { id: session.sub }, select: { id: true, role: true, status: true } }) : null;

  if (!user || user.status !== "ACTIVE") {
    const url = new URL("/login", request.url);
    if (user && user.status !== "ACTIVE") url.searchParams.set("error", "suspended");
    const res = NextResponse.redirect(url);
    res.cookies.delete(SESSION_COOKIE);
    return res;
  }

  const role = user.role as Role;
  const res = NextResponse.redirect(new URL(landingFor(role, next), request.url));
  res.cookies.set(SESSION_COOKIE, await signSession({ sub: user.id, role }), sessionCookieOptions());
  return res;
}

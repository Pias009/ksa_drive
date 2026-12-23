import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, homeFor, needsRefresh, ruleFor, sessionCookieOptions, signSession, verifySession, type VerifiedSession } from "@/lib/session";

// The proxy only reads the signed cookie (no database). Whether the account still exists, is active and has the
// role in the cookie is checked by the pages (requireUser / getUser) and fixed at /auth/sync.

/** Sliding session: while someone keeps using the app their cookie is renewed, so they never have to log in again. */
async function withRenewal(res: NextResponse, session: VerifiedSession | null) {
  if (session && needsRefresh(session)) {
    res.cookies.set(SESSION_COOKIE, await signSession({ sub: session.sub, role: session.role }), sessionCookieOptions());
  }
  return res;
}

export async function proxy(request: NextRequest) {
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  return withRenewal(await route(request, session), session);
}

async function route(request: NextRequest, session: VerifiedSession | null): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;

  if (pathname === "/admin/login") {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", "/admin");
    return NextResponse.redirect(url);
  }

  const rule = ruleFor(pathname);
  if (!rule) return NextResponse.next();

  if (!session) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  if (!rule.roles.includes(session.role)) {
    // If attempting to access /admin with a non-admin account, redirect to /login so they can switch accounts
    if (pathname.startsWith("/admin")) {
      const url = new URL("/login", request.url);
      url.searchParams.set("next", pathname + search);
      return NextResponse.redirect(url);
    }
    return NextResponse.redirect(new URL(homeFor(session.role), request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dev/:path*", "/admin/:path*", "/driver/:path*", "/ride/:path*", "/profile/:path*", "/onboarding/:path*", "/login", "/join/:path*"],
};

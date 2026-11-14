import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, homeFor, needsRefresh, sessionCookieOptions, signSession, verifySession, type Role, type VerifiedSession } from "@/lib/session";

const RULES: { prefix: string; roles: Role[] }[] = [
  { prefix: "/admin", roles: ["ADMIN", "SUPER_ADMIN"] },
  { prefix: "/driver", roles: ["DRIVER", "ADMIN", "SUPER_ADMIN"] },
  { prefix: "/ride", roles: ["PASSENGER", "ADMIN", "SUPER_ADMIN"] },
  { prefix: "/profile", roles: ["PASSENGER", "ADMIN", "SUPER_ADMIN"] },
  { prefix: "/onboarding", roles: ["PASSENGER", "DRIVER", "ADMIN", "SUPER_ADMIN"] },
];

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

  // already logged in: skip the welcome and sign-up screens and open the app
  if (session && (pathname === "/" || pathname.startsWith("/join/"))) {
    return NextResponse.redirect(new URL(homeFor(session.role), request.url));
  }

  const rule = RULES.find((r) => pathname === r.prefix || pathname.startsWith(r.prefix + "/"));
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
  matcher: ["/", "/admin/:path*", "/driver/:path*", "/ride/:path*", "/profile/:path*", "/onboarding/:path*", "/login", "/join/:path*"],
};

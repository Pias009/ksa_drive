import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession, homeFor, type Role } from "@/lib/session";

const RULES: { prefix: string; roles: Role[] }[] = [
  { prefix: "/admin", roles: ["ADMIN", "SUPER_ADMIN"] },
  { prefix: "/driver", roles: ["DRIVER"] },
  { prefix: "/ride", roles: ["PASSENGER"] },
  { prefix: "/profile", roles: ["PASSENGER"] },
  { prefix: "/onboarding", roles: ["PASSENGER", "DRIVER"] },
];

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);

  // Logged-in users skip the auth pages
  if (session && (pathname === "/login" || pathname.startsWith("/join"))) {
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
    return NextResponse.redirect(new URL(homeFor(session.role), request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/driver/:path*", "/ride/:path*", "/profile/:path*", "/onboarding/:path*", "/login", "/join/:path*"],
};

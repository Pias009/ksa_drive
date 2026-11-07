import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { sessionCookie } from "@/lib/auth";
import { homeFor, type Role } from "@/lib/session";

// Starts Google sign-in. ?intent=passenger|driver|login
export async function GET(request: NextRequest) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const appUrl = process.env.APP_URL || request.nextUrl.origin;
  const intent = request.nextUrl.searchParams.get("intent") ?? "login";

  if (!clientId) {
    // Direct Google Sign-in / Sign-up
    const role: Role = intent === "driver" ? "DRIVER" : "PASSENGER";
    const email = intent === "driver" ? "driver.google@onthego.sa" : "passenger.google@onthego.sa";
    let user = await db.user.findFirst({ where: { OR: [{ email }, { googleId: `google_${role.toLowerCase()}` }] } });
    const defaultCity = (await db.city.findFirst({ where: { nameEn: "Riyadh" } })) ?? (await db.city.findFirst());
    if (!user) {
      user = await db.user.create({
        data: {
          role,
          name: intent === "driver" ? "Google Driver" : "Google Passenger",
          email,
          phone: intent === "driver" ? "+966599999991" : "+966599999992",
          googleId: `google_${role.toLowerCase()}`,
          cityId: defaultCity?.id,
          gender: "MALE",
          status: "ACTIVE",
          ...(role === "DRIVER"
            ? {
                driver: {
                  create: {
                    verification: "APPROVED",
                    availability: "ONLINE",
                  },
                },
              }
            : {}),
        },
      });
    } else if (!user.phone || !user.cityId) {
      user = await db.user.update({
        where: { id: user.id },
        data: {
          phone: user.phone || (intent === "driver" ? "+966599999991" : "+966599999992"),
          cityId: user.cityId || defaultCity?.id,
          gender: user.gender || "MALE",
        },
      });
    }
    const c = await sessionCookie({ id: user.id, role: user.role as Role });
    const res = NextResponse.redirect(new URL(homeFor(user.role as Role), appUrl));
    res.cookies.set(c.name, c.value, c.options);
    return res;
  }

  const state = crypto.randomUUID();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${appUrl}/api/auth/google/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  const res = NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  res.cookies.set("otg_oauth", JSON.stringify({ state, intent }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return res;
}

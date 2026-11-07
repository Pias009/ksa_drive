import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { sessionCookie } from "@/lib/auth";
import { homeFor, type Role } from "@/lib/session";

type GoogleUser = { sub: string; email: string; email_verified?: boolean; name?: string; picture?: string };

export async function GET(request: NextRequest) {
  const appUrl = process.env.APP_URL || request.nextUrl.origin;
  const fail = (code: string) => NextResponse.redirect(new URL(`/login?error=${code}`, appUrl));

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  let saved: { state: string; intent: string } | null = null;
  try {
    saved = JSON.parse(request.cookies.get("otg_oauth")?.value ?? "null");
  } catch {}
  if (!code || !saved || saved.state !== state) return fail("google_state");

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      redirect_uri: `${appUrl}/api/auth/google/callback`,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) return fail("google_token");
  const { access_token } = (await tokenRes.json()) as { access_token: string };
  const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  if (!infoRes.ok) return fail("google_profile");
  const g = (await infoRes.json()) as GoogleUser;
  if (!g.email || g.email_verified === false) return fail("google_email");
  const email = g.email.toLowerCase();

  let user = await db.user.findFirst({ where: { OR: [{ googleId: g.sub }, { email }] } });
  if (user) {
    if (user.status !== "ACTIVE") return fail("suspended");
    if (!user.googleId) user = await db.user.update({ where: { id: user.id }, data: { googleId: g.sub, photo: user.photo ?? g.picture } });
  } else {
    const role: Role = saved.intent === "driver" ? "DRIVER" : "PASSENGER";
    const defaultCity = (await db.city.findFirst({ where: { nameEn: "Riyadh" } })) ?? (await db.city.findFirst());
    const randomSuffix = Math.floor(10000000 + Math.random() * 90000000);
    user = await db.user.create({
      data: {
        role,
        name: g.name ?? email.split("@")[0],
        email,
        phone: `+9665${randomSuffix}`,
        googleId: g.sub,
        photo: g.picture,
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
  }

  const c = await sessionCookie({ id: user.id, role: user.role as Role });
  const dest = homeFor(user.role as Role);
  const res = NextResponse.redirect(new URL(dest, appUrl));
  res.cookies.set(c.name, c.value, c.options);
  res.cookies.delete("otg_oauth");
  return res;
}

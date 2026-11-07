import { NextResponse, type NextRequest } from "next/server";

// Starts Google (Gmail) sign-in. ?intent=passenger|driver|login
export async function GET(request: NextRequest) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const appUrl = process.env.APP_URL || request.nextUrl.origin;
  if (!clientId) {
    return NextResponse.redirect(new URL("/login?error=google_not_configured", appUrl));
  }
  const intent = request.nextUrl.searchParams.get("intent") ?? "login";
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

import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ActionError } from "@/lib/auth";
import { RIDE_STATUS_LABEL } from "@/lib/constants";
import { SESSION_COOKIE } from "@/lib/session";

// Helpers for the iOS / Android app API (/api/v1/*).
// The app sends the same session token the website keeps in its cookie (Cookie: otg_session=…), so every
// server action and page loader runs unchanged: web and app always follow the same rules.

/** Header the app sends on every request. Browsers can't add it cross-site without CORS, so it also blocks CSRF. */
export const APP_HEADER = "x-goti-app";

export function fromApp(request: Request) {
  return request.headers.get(APP_HEADER) === "1";
}

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

/** Path from a Next.js redirect() thrown inside a server action / loader, or null. */
function redirectPath(e: unknown): string | null {
  const digest = e && typeof e === "object" && "digest" in e ? String((e as { digest: unknown }).digest) : "";
  if (!digest.startsWith("NEXT_REDIRECT;")) return null;
  const parts = digest.split(";");
  return parts.slice(2, -2).join(";") || "/";
}

function isNotFound(e: unknown) {
  const digest = e && typeof e === "object" && "digest" in e ? String((e as { digest: unknown }).digest) : "";
  return digest.startsWith("NEXT_HTTP_ERROR_FALLBACK;404") || digest === "NEXT_NOT_FOUND";
}

/** One row of a trip list (website: components/RideTable.tsx). */
export function rideRow(
  r: { id: string; status: string; createdAt: Date; finalFare: number | null; offeredFare: number; km: number; tripType: string; minutes: number; stops: { place: { nameEn: string } }[] },
  other: string | null,
) {
  return {
    id: r.id,
    status: r.status,
    statusLabel: RIDE_STATUS_LABEL[r.status],
    createdAt: r.createdAt,
    finalFare: r.finalFare,
    offeredFare: r.offeredFare,
    km: r.km,
    tripType: r.tripType,
    minutes: r.minutes,
    stops: r.stops.map((s) => s.place.nameEn),
    other,
  };
}

/** The session token after the request ran: set by login / sign-up, removed by logout. */
async function sessionAfter(before: string | undefined) {
  const after = (await cookies()).get(SESSION_COOKIE)?.value || undefined;
  if (after === before) return {};
  return after ? { token: after } : { loggedOut: true };
}

/**
 * Run a loader / action for the app and answer with JSON.
 * - redirect("/x") from the shared code → { redirect: "/x" } (the app opens the matching screen);
 *   a redirect to /login or /auth/sync means the session is gone → 401.
 * - notFound() → 404, a thrown error → { error } with 400 (401/403 for login / permission errors).
 */
export async function run(request: Request, fn: () => Promise<unknown>) {
  if (!fromApp(request)) return json({ error: "Not allowed." }, 403);
  const before = (await cookies()).get(SESSION_COOKIE)?.value || undefined;
  try {
    const data = await fn();
    return json({ ...(data && typeof data === "object" && !Array.isArray(data) ? data : { data }), ...(await sessionAfter(before)) });
  } catch (e) {
    const to = redirectPath(e);
    if (to) {
      if (to === "/login" || to.startsWith("/login?") || to === "/auth/sync") return json({ error: "Please log in again.", redirect: "/login" }, 401);
      return json({ redirect: to, ...(await sessionAfter(before)) });
    }
    if (isNotFound(e)) return json({ error: "Not found." }, 404);
    const msg = e instanceof Error ? e.message : "Something went wrong.";
    if (e instanceof ActionError) return json({ error: msg }, msg.startsWith("Please log in") ? 401 : 403);
    console.error("mobile api:", e);
    return json({ error: msg.includes("Unique constraint") ? "That value is already in use." : msg || "Something went wrong." }, 400);
  }
}

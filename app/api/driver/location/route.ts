import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { carMotion } from "@/lib/car-motion";
import { db } from "@/lib/db";
import { GPS_PROBLEMS, type GpsProblem } from "@/lib/gps-status";
import { trackTrip } from "@/lib/live-trip";
import { getTimings } from "@/lib/timings-store";

/** Phones report every second while driving; stops passed and "is someone watching" don't need checking that often. */
const TRACK_EVERY_MS = 4_000;
const tracked = new Map<string, { at: number; watched: boolean }>();

async function track(userId: string, here: { lat: number; lng: number; accuracy: number | null }, nowMs: number) {
  const last = tracked.get(userId);
  if (last && nowMs - last.at < TRACK_EVERY_MS) return last.watched;
  const watched = await trackTrip(userId, here);
  tracked.set(userId, { at: nowMs, watched });
  return watched;
}

/**
 * A phone that loses GPS for a moment falls back to Wi-Fi or cell towers, hundreds of metres off, and would throw the car
 * onto another road and back. Such a reading is skipped while there is a recent, much better one.
 */
const ROUGH_M = 40;
const GOOD_FOR_MS = 10_000;
function tooRough(accuracy: number | null, before: { gpsAccuracy: number | null; locAt: Date | null } | null, nowMs: number) {
  if (accuracy == null || accuracy <= ROUGH_M || before?.gpsAccuracy == null || !before.locAt) return false;
  return accuracy > before.gpsAccuracy * 2.5 && nowMs - before.locAt.getTime() < GOOD_FOR_MS;
}

/** km/h from any version of the page or app: `kmh` now; `speed` was m/s when sent with `src`, km/h before that. */
function speedOf(body: Record<string, unknown>): number | null {
  if (typeof body.kmh === "number") return body.kmh;
  if (typeof body.speed !== "number") return null;
  return body.src === undefined ? body.speed : body.speed * 3.6;
}

// The chauffeur's phone reports here while online or on a trip: its position, or why it can't read one. Only the
// latest is kept, for the admin live map, the passenger of the current booking and the dev panel. Also counts as the "still active" heartbeat.
// The answer tells the phone how often to report while standing (dev panel), so a new delay needs no extra requests.
export async function POST(req: Request) {
  const began = performance.now();
  const user = await getUser();
  if (!user || user.role !== "DRIVER") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const now = new Date();
  const gpsSource = body?.src === "web" ? "web" : "app"; // app versions before the dev panel send no src
  let data;
  let here: { lat: number; lng: number; accuracy: number | null } | null = null;
  if (body?.problem !== undefined) {
    if (!GPS_PROBLEMS.includes(body.problem as GpsProblem)) return NextResponse.json({ error: "Invalid problem" }, { status: 400 });
    data = { gpsProblem: body.problem as string, gpsProblemAt: now, gpsSource, lastSeenAt: now };
  } else {
    const lat = body?.lat;
    const lng = body?.lng;
    if (typeof lat !== "number" || typeof lng !== "number" || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) {
      return NextResponse.json({ error: "Invalid position" }, { status: 400 });
    }
    const num = (v: unknown, max: number) => (typeof v === "number" && v >= 0 && v <= max ? v : null);
    const gpsAccuracy = num(body.acc, 1e6);
    const kmh = speedOf(body);
    const before = user.driver;
    const alive = { netMs: num(body.netMs, 60_000), gpsProblem: null, gpsProblemAt: null, gpsSource, lastSeenAt: now };
    if (tooRough(gpsAccuracy, before, now.getTime())) data = alive;
    else {
      here = { lat, lng, accuracy: gpsAccuracy };
      const motion = carMotion(before, { lat, lng, accuracy: gpsAccuracy, speedMps: kmh == null ? null : kmh / 3.6, heading: body.heading }, now.getTime());
      data = { ...alive, lat, lng, ...motion, locAt: now, gpsAccuracy };
    }
  }
  const [{ count }, { gpsEverySec, tripGpsSec }, watched] = await Promise.all([
    db.driverProfile.updateMany({ where: { userId: user.id, availability: { in: ["ONLINE", "ON_TRIP"] } }, data }),
    getTimings(),
    here ? track(user.id, here, now.getTime()) : (tracked.get(user.id)?.watched ?? false),
  ]);
  return NextResponse.json({ saved: count > 0, everySec: watched ? Math.min(tripGpsSec, gpsEverySec) : gpsEverySec, took: performance.now() - began });
}

import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { carMotion } from "@/lib/car-motion";
import { db } from "@/lib/db";
import { GPS_PROBLEMS, type GpsProblem } from "@/lib/gps-status";
import { trackTrip } from "@/lib/live-trip";
import { getTimings } from "@/lib/timings-store";

// The chauffeur's phone reports here while online or on a trip: its position, or why it can't read one. Only the
// latest is kept, for the admin live map, the passenger of the current booking and the dev panel. Also counts as the "still active" heartbeat.
// The answer tells the phone how often to report (dev panel), so a new delay needs no extra requests.
export async function POST(req: Request) {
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
    const acc = body?.acc;
    if (typeof lat !== "number" || typeof lng !== "number" || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) {
      return NextResponse.json({ error: "Invalid position" }, { status: 400 });
    }
    const gpsAccuracy = typeof acc === "number" && acc >= 0 && acc < 1e6 ? acc : null;
    here = { lat, lng, accuracy: gpsAccuracy };
    const before = await db.driverProfile.findUnique({ where: { userId: user.id }, select: { lat: true, lng: true, locAt: true, heading: true } });
    const motion = carMotion(before, { lat, lng, accuracy: gpsAccuracy, speedMps: body?.speed, heading: body?.heading }, now.getTime());
    data = { lat, lng, ...motion, locAt: now, gpsProblem: null, gpsProblemAt: null, gpsAccuracy, gpsSource, lastSeenAt: now };
  }
  const [{ count }, { gpsEverySec, tripGpsSec }, watched] = await Promise.all([
    db.driverProfile.updateMany({ where: { userId: user.id, availability: { in: ["ONLINE", "ON_TRIP"] } }, data }),
    getTimings(),
    here ? trackTrip(user.id, here) : false,
  ]);
  return NextResponse.json({ saved: count > 0, everySec: watched ? Math.min(tripGpsSec, gpsEverySec) : gpsEverySec });
}

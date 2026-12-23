import "server-only";
import { db } from "@/lib/db";
import type { MapDriver } from "@/components/map/DriverMap";

/** A position older than this is from an earlier session or a phone that stopped reporting: don't show it. */
const HIDE_AFTER_MS = 30 * 60_000;
/** Older than this: shown greyed out, the chauffeur may have moved on. */
const STALE_AFTER_MS = 2 * 60_000;
/** A parked phone reports every 20 s: this long without one means it has lost its connection (or closed the page). */
const NO_SIGNAL_AFTER_MS = 45_000;

/** Active chauffeurs with their latest position, for the admin live map. */
export async function liveDrivers(): Promise<MapDriver[]> {
  const rows = await db.driverProfile.findMany({
    where: { availability: { in: ["ONLINE", "ON_TRIP"] } },
    select: { id: true, availability: true, plateNumber: true, lat: true, lng: true, speed: true, heading: true, netMs: true, locAt: true, user: { select: { name: true, phone: true } } },
    orderBy: { id: "asc" },
  });
  const now = Date.now();
  return rows.map((d) => {
    const age = d.locAt ? now - d.locAt.getTime() : Infinity;
    return {
      id: d.id,
      name: d.user.name,
      phone: d.user.phone,
      plate: d.plateNumber,
      onTrip: d.availability === "ON_TRIP",
      pos: d.lat != null && d.lng != null && age < HIDE_AFTER_MS ? { lat: d.lat, lng: d.lng } : null,
      speed: d.speed,
      heading: d.heading,
      netMs: d.netMs != null && age < NO_SIGNAL_AFTER_MS ? Math.round(d.netMs) : null,
      silent: age >= NO_SIGNAL_AFTER_MS,
      at: d.locAt?.getTime() ?? null,
      seconds: Number.isFinite(age) ? Math.max(0, age / 1000) : null,
      stale: age > STALE_AFTER_MS,
    };
  });
}

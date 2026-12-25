import "server-only";
import type { MapDriver } from "@/components/map/DriverMap";
import { db } from "@/lib/db";
import { staleAfterMs } from "@/lib/gps-status";
import { LIVE_STATUSES, liveRideSelect, quickLeft } from "@/lib/live-trip";
import { getTimings } from "@/lib/timings-store";

/** A position older than this is from an earlier session or a phone that stopped reporting: don't show it. */
const HIDE_AFTER_MS = 30 * 60_000;
/** The map asks every second; bookings change far less often. */
const RIDES_CACHE_MS = 5_000;

const findRides = (driverIds: string[]) =>
  db.ride.findMany({
    where: { driverId: { in: driverIds }, status: { in: [...LIVE_STATUSES] } },
    select: { ...liveRideSelect, passenger: { select: { name: true } } },
    orderBy: { scheduledAt: "asc" },
  });
let rideCache: { key: string; at: number; rides: Awaited<ReturnType<typeof findRides>> } | null = null;

async function ridesOf(driverIds: string[]) {
  const key = driverIds.join();
  if (!rideCache || rideCache.key !== key || Date.now() - rideCache.at > RIDES_CACHE_MS) rideCache = { key, at: Date.now(), rides: driverIds.length ? await findRides(driverIds) : [] };
  return rideCache.rides;
}

/** Active chauffeurs with their latest position and current booking, for the admin live map. */
export async function liveDrivers(): Promise<MapDriver[]> {
  const [rows, { gpsEverySec }] = await Promise.all([
    db.driverProfile.findMany({
      where: { availability: { in: ["ONLINE", "ON_TRIP"] } },
      select: { id: true, userId: true, availability: true, plateNumber: true, lat: true, lng: true, speedKmh: true, heading: true, gpsAccuracy: true, netMs: true, locAt: true, user: { select: { name: true, phone: true } } },
      orderBy: { id: "asc" },
    }),
    getTimings(),
  ]);
  const rides = await ridesOf(rows.map((d) => d.userId));
  const staleMs = staleAfterMs(gpsEverySec);
  // two missed reports of a parked phone: it has lost its connection (or closed the page)
  const silentMs = Math.max(45, gpsEverySec * 2 + 5) * 1000;
  const now = Date.now();
  return rows.map((d) => {
    const age = d.locAt ? now - d.locAt.getTime() : Infinity;
    const pos = d.lat != null && d.lng != null && age < HIDE_AFTER_MS ? { lat: d.lat, lng: d.lng } : null;
    // the trip being driven now, otherwise the next one
    const mine = rides.filter((r) => r.driverId === d.userId);
    const ride = mine.find((r) => r.status === "STARTED" || r.status === "DRIVER_ARRIVED") ?? mine[0];
    const left = ride && pos ? quickLeft(ride, pos) : null;
    return {
      id: d.id,
      name: d.user.name,
      phone: d.user.phone,
      plate: d.plateNumber,
      onTrip: d.availability === "ON_TRIP",
      pos,
      accuracy: d.gpsAccuracy,
      speed: d.speedKmh,
      heading: d.heading,
      netMs: d.netMs != null && age < silentMs ? Math.round(d.netMs) : null,
      silent: age >= silentMs,
      at: d.locAt?.getTime() ?? null,
      seconds: Number.isFinite(age) ? Math.max(0, age / 1000) : null,
      stale: age > staleMs,
      trip: ride ? { rideId: ride.id, passenger: ride.passenger.name, to: left?.to ?? null, km: left?.km ?? null, minutes: left?.minutes ?? null, approx: left?.approx ?? false } : null,
    };
  });
}

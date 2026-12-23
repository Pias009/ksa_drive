import { DriverMap, type MapDriver } from "@/components/map/DriverMap";
import { LiveRefresh } from "@/components/LiveRefresh";
import { PageTitle } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { sweepStale } from "@/lib/dispatch";
import { staleAfterMs } from "@/lib/gps-status";
import { LIVE_STATUSES, liveRideSelect, quickLeft } from "@/lib/live-trip";
import { getTimings } from "@/lib/timings-store";

export const metadata = { title: "Live map" };

/** A position older than this is from an earlier session or a phone that stopped reporting: don't show it. */
const HIDE_AFTER_MS = 30 * 60_000;

export default async function LiveMap() {
  await requireAdmin();
  await sweepStale(true);
  const { gpsEverySec, mapRefreshSec } = await getTimings();
  // older than this: shown greyed out, the chauffeur may have moved on
  const staleMs = staleAfterMs(gpsEverySec);
  const rows = await db.driverProfile.findMany({
    where: { availability: { in: ["ONLINE", "ON_TRIP"] } },
    include: { user: { select: { name: true, phone: true } } },
  });
  const rides = await db.ride.findMany({
    where: { driverId: { in: rows.map((d) => d.userId) }, status: { in: [...LIVE_STATUSES] } },
    select: { ...liveRideSelect, passenger: { select: { name: true } } },
    orderBy: { scheduledAt: "asc" },
  });
  // eslint-disable-next-line react-hooks/purity -- server component, rendered once per request
  const now = Date.now();
  const drivers: MapDriver[] = rows.map((d) => {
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
      seconds: Number.isFinite(age) ? Math.round(age / 1000) : null,
      stale: age > staleMs,
      speedKmh: d.speedKmh,
      trip: ride ? { rideId: ride.id, passenger: ride.passenger.name, to: left?.to ?? null, km: left?.km ?? null, minutes: left?.minutes ?? null, approx: left?.approx ?? false } : null,
    };
  });

  return (
    <div>
      <LiveRefresh seconds={mapRefreshSec} />
      <PageTitle title="Live map" sub={`Where active chauffeurs are now. Green is free, blue is on a trip, grey hasn't reported for over ${Math.round(staleMs / 60_000)} minutes. ~ marks an estimate; open a trip for the exact road distance.`} />
      <DriverMap drivers={drivers} />
    </div>
  );
}

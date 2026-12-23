import { DriverMap, type MapDriver } from "@/components/map/DriverMap";
import { LiveRefresh } from "@/components/LiveRefresh";
import { PageTitle } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { sweepStale } from "@/lib/dispatch";

export const metadata = { title: "Live map" };

/** A position older than this is from an earlier session or a phone that stopped reporting: don't show it. */
const HIDE_AFTER_MS = 30 * 60_000;
/** Older than this: shown greyed out, the chauffeur may have moved on. */
const STALE_AFTER_MS = 2 * 60_000;

export default async function LiveMap() {
  await requireAdmin();
  await sweepStale(true);
  const rows = await db.driverProfile.findMany({
    where: { availability: { in: ["ONLINE", "ON_TRIP"] } },
    include: { user: { select: { name: true, phone: true } } },
  });
  // eslint-disable-next-line react-hooks/purity -- server component, rendered once per request
  const now = Date.now();
  const drivers: MapDriver[] = rows.map((d) => {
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
      seconds: Number.isFinite(age) ? Math.round(age / 1000) : null,
      stale: age > STALE_AFTER_MS,
    };
  });

  return (
    <div>
      <LiveRefresh seconds={4} />
      <PageTitle title="Live map" sub="Where active chauffeurs are now. Green is free, blue is on a trip, grey hasn't reported for over 2 minutes. Tap a car to follow it." />
      <DriverMap drivers={drivers} />
    </div>
  );
}

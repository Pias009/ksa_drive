import { pinnedLabel, stopPoint } from "@/lib/stop-point";
import { arrivalView } from "@/lib/ride-view";
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { offerIdsForDriver, sweepStale } from "@/lib/dispatch";
import { getSettings } from "@/lib/settings";
import { parseJSON } from "@/lib/utils";

// Polled by the driver dashboard every few seconds. Also acts as the "still active" heartbeat.
// Admin mode on: the admin assigns rides and the driver accepts or declines.
// Admin mode off: open bookings of the driver's car type are offered here ("offers"); the first to accept gets one.
export async function GET() {
  const user = await getUser();
  if (!user || user.role !== "DRIVER") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const driver = await db.driverProfile.update({ where: { userId: user.id }, data: { lastSeenAt: new Date() }, include: { currentPlace: true } });
  await sweepStale();
  const fresh = await db.driverProfile.findUnique({ where: { id: driver.id }, select: { availability: true } });
  const s = await getSettings();

  const offerIds = await offerIdsForDriver(user.id);
  const rides = await db.ride.findMany({
    where: { OR: [{ driverId: user.id, status: { in: ["ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"] } }, { id: { in: offerIds } }] },
    include: {
      stops: { include: { place: { include: { city: { select: { nameEn: true } } } } }, orderBy: { order: "asc" } },
      passenger: { select: { name: true, avgRating: true, ratingCount: true, phone: true } },
      category: true,
    },
    orderBy: { scheduledAt: "asc" },
  });
  const services = await db.service.findMany();
  const label = (k: string) => services.find((x) => x.key === k)?.label ?? k;

  const item = (r: (typeof rides)[number]) => ({
    id: r.id,
    status: r.status,
    tripType: r.tripType,
    scheduledAt: r.scheduledAt,
    assignedAt: r.assignedAt,
    acceptBy: r.assignedAt ? new Date(r.assignedAt.getTime() + s.driverAcceptMin * 60_000) : null,
    stops: r.stops.map((x, i) => {
      // a pinned pickup / drop-off shows its road and landmark, not the saved place (which can be far away)
      const spot = pinnedLabel(r, i, r.stops.length);
      return {
      name: spot?.name ?? x.place.nameEn,
      sub: spot?.sub ?? ([x.place.nameAr, x.place.city?.nameEn].filter(Boolean).join(" · ") || null),
      type: x.type,
      breakMinutes: x.breakMinutes,
      lat: stopPoint(r, i, r.stops.length, x.place).lat,
      lng: stopPoint(r, i, r.stops.length, x.place).lng,
      };
    }),
    km: r.km,
    minutes: r.minutes,
    breakMinutes: r.breakMinutes,
    fare: r.finalFare ?? r.offeredFare,
    seats: r.seats,
    acRequired: r.acRequired,
    womenOnly: r.womenOnly,
    category: r.category?.name ?? null,
    services: parseJSON<string[]>(r.services, []).map(label),
    note: r.note,
    arrival: arrivalView(r),
    passenger: {
      name: r.passenger.name.split(" ")[0],
      rating: r.passenger.avgRating,
      ratingCount: r.passenger.ratingCount,
      // contact only once this chauffeur has accepted the ride (same rule as the ride page)
      phone: r.driverId === user.id && r.status === "ACCEPTED" ? r.passenger.phone : null,
    },
  });

  return NextResponse.json(
    {
      availability: fresh?.availability ?? driver.availability,
      currentArea: driver.currentPlace?.nameEn ?? null,
      adminMode: s.adminDispatch !== 0,
      offers: rides.filter((r) => r.status === "OPEN" && offerIds.includes(r.id)).map((r) => ({ ...item(r), acceptBy: null })),
      assignments: rides.filter((r) => r.status === "ASSIGNED").map(item),
      upcoming: rides.filter((r) => r.status === "ACCEPTED").map(item),
      active: rides.filter((r) => r.status === "DRIVER_ARRIVED" || r.status === "STARTED").map(item),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

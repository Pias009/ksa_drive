import "server-only";
import { after } from "next/server";
import type { CurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { extraOfRide, nearPath, NO_EXTRA_PATH, trackExtra, type ExtraState } from "@/lib/extra-distance";
import { saveRoad } from "@/lib/extra-road";
import { haversineKm, type LatLng } from "@/lib/geo";
import { staleAfterMs } from "@/lib/gps-status";
import { knownLeg, liveLeg, type Leg } from "@/lib/live-leg";
import { meterOfRide, trackMeter } from "@/lib/meter";
import { notify } from "@/lib/notify";
import { getSettings } from "@/lib/settings";
import { stopPoint } from "@/lib/stop-point";
import { getTimings } from "@/lib/timings-store";
import { sar } from "@/lib/utils";

// The car of one booking, live, until the trip ends. The team sees it as soon as a chauffeur is assigned, the passenger
// from 2 hours before pickup (or when the chauffeur sets off earlier): a booking can be assigned a day ahead.

export const LIVE_STATUSES = ["ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"] as const;

/** A position older than this is from an earlier session: the car isn't shown at all. */
const HIDE_AFTER_MS = 30 * 60_000;
/** The passenger sees the car, and the phone reports more often, from this long before pickup. */
const WATCH_BEFORE_MS = 2 * 3_600_000;
/** Speed older than this says nothing about now. */
const SPEED_FRESH_MS = 45_000;

export const liveRideSelect = {
  id: true,
  passengerId: true,
  driverId: true,
  status: true,
  scheduledAt: true,
  pickupLat: true,
  pickupLng: true,
  dropLat: true,
  dropLng: true,
  extraM: true,
  stops: {
    orderBy: { order: "asc" as const },
    select: { type: true, breakMinutes: true, reachedAt: true, place: { select: { lat: true, lng: true, nameEn: true } } },
  },
};

type LiveRide = {
  id: string;
  status: string;
  pickupLat: number | null;
  pickupLng: number | null;
  dropLat: number | null;
  dropLng: number | null;
  extraM: number | null;
  stops: { type: string; breakMinutes: number; reachedAt: Date | null; place: LatLng & { nameEn: string } }[];
};

/** What the car still has to drive to: the pickup, then the stops it hasn't passed and the drop-off. */
function aheadOf(ride: LiveRide): { to: "pickup" | "drop" | null; name: string | null; targets: LatLng[]; breakMinutes: number } {
  const points = ride.stops.map((s, i) => ({ ...s, at: stopPoint(ride, i, ride.stops.length, s.place) }));
  const xy = (p: LatLng) => ({ lat: p.lat, lng: p.lng });
  if ((ride.status === "ASSIGNED" || ride.status === "ACCEPTED") && points[0]) return { to: "pickup", name: points[0].place.nameEn, targets: [xy(points[0].at)], breakMinutes: 0 };
  // an hourly booking without a destination has nothing to arrive at
  if (ride.status !== "STARTED" || points.length < 2) return { to: null, name: null, targets: [], breakMinutes: 0 };
  // past the drop-off the car goes where the passenger wants: no way back to it
  if (ride.extraM) return { to: null, name: null, targets: [], breakMinutes: 0 };
  const left = points.slice(1).filter((p, i, all) => i === all.length - 1 || !p.reachedAt);
  return {
    to: "drop",
    name: left[left.length - 1].place.nameEn,
    targets: left.map((p) => xy(p.at)),
    breakMinutes: left.reduce((sum, p) => sum + p.breakMinutes, 0),
  };
}

const round = (leg: Leg, breakMinutes: number) => ({
  km: leg.km < 10 ? Math.round(leg.km * 10) / 10 : Math.round(leg.km),
  minutes: Math.max(1, Math.round(leg.minutes + breakMinutes)),
  approx: leg.approx,
});

/** Distance and time left for the admin live map list, without asking the routing servers. */
export function quickLeft(ride: LiveRide, car: LatLng) {
  const a = aheadOf(ride);
  return a.to ? { to: a.to, ...round(knownLeg(ride.id, car, a.targets), a.breakMinutes) } : null;
}

/** `haveRoute`: the version of the road line the screen already has, so it isn't sent again. Null = not theirs to see. */
export async function getLiveTrip(rideId: string, user: CurrentUser, haveRoute: number) {
  const ride = await db.ride.findUnique({
    where: { id: rideId },
    select: { ...liveRideSelect, driver: { select: { driver: { select: { availability: true, lat: true, lng: true, locAt: true, speedKmh: true, heading: true, gpsAccuracy: true } } } } },
  });
  if (!ride) return null;
  const team = user.role === "ADMIN" || user.role === "SUPER_ADMIN";
  if (ride.passengerId !== user.id && !team) return null;

  const none = { status: ride.status, car: null, busy: false, to: null, toName: null, left: null, arriveAt: null, route: null, opensAt: null as string | null, onTheWay: false };
  if (!(LIVE_STATUSES as readonly string[]).includes(ride.status)) return none;
  const now = Date.now();
  const onTheWay = ride.status === "ACCEPTED" && Boolean(await db.notification.findFirst({ where: { rideId: ride.id, type: "DRIVER_ON_THE_WAY" }, select: { id: true } }));
  const opensAt = (ride.status === "ASSIGNED" || ride.status === "ACCEPTED") && ride.scheduledAt ? ride.scheduledAt.getTime() - WATCH_BEFORE_MS : 0;
  if (!team && !onTheWay && now < opensAt) return { ...none, opensAt: new Date(opensAt).toISOString() };

  const d = ride.driver?.driver;
  const age = d?.locAt ? now - d.locAt.getTime() : Infinity;
  if (!d || d.availability === "OFFLINE" || d.lat == null || d.lng == null || age > HIDE_AFTER_MS) return { ...none, onTheWay };

  const here = { lat: d.lat, lng: d.lng };
  const ahead = aheadOf(ride);
  const beforePickup = ahead.to === "pickup";
  const [{ gpsEverySec }, other, leg] = await Promise.all([
    getTimings(),
    beforePickup && ride.driverId ? db.ride.findFirst({ where: { driverId: ride.driverId, id: { not: ride.id }, status: { in: ["DRIVER_ARRIVED", "STARTED"] } }, select: { id: true } }) : null,
    ahead.to ? liveLeg(ride.id, here, ahead.targets) : null,
  ]);
  const left = leg ? round(leg, ahead.breakMinutes) : null;
  const stale = age > staleAfterMs(gpsEverySec);
  return {
    ...none,
    onTheWay,
    car: {
      ...here,
      heading: d.heading,
      speedKmh: age <= SPEED_FRESH_MS ? d.speedKmh : null,
      accuracy: d.gpsAccuracy,
      /** tells a new position from a repeated one */
      at: d.locAt!.getTime(),
      ageSec: Math.round(age / 1000),
      ageMs: age,
      stale,
    },
    /** Still driving another passenger. */
    busy: Boolean(other),
    to: ahead.to,
    toName: ahead.name,
    left,
    // a clock time only once the car is really on its way: a booking for tomorrow is assigned today
    arriveAt: left && !stale && !other && (ride.status === "STARTED" || onTheWay) ? new Date(now + left.minutes * 60_000).toISOString() : null,
    route: leg?.route ? { v: leg.route.v, alongKm: leg.route.alongKm, line: leg.route.v === haveRoute ? null : leg.route.line.map((p) => [p.lat, p.lng] as [number, number]) } : null,
  };
}

export type LiveTrip = NonNullable<Awaited<ReturnType<typeof getLiveTrip>>>;

const REACHED_KM = 0.2;

/**
 * After a chauffeur's position came in: runs the meter, ticks off the stops the car has reached and counts the metres driven past the drop-off.
 * Returns whether someone may be watching this car now, so the phone should report more often.
 */
export async function trackTrip(driverId: string, here: LatLng & { accuracy: number | null }): Promise<boolean> {
  const rides = await db.ride.findMany({
    where: {
      // isSet: MongoDB doesn't count a missing field (bookings made before reachedAt existed) as null
      driverId,
      OR: [
        { status: { in: ["DRIVER_ARRIVED", "STARTED"] } },
        { status: { in: ["ASSIGNED", "ACCEPTED"] }, OR: [{ scheduledAt: null }, { scheduledAt: { lte: new Date(Date.now() + WATCH_BEFORE_MS) } }] },
      ],
    },
    select: {
      id: true, status: true, tripType: true, passengerId: true, passengerDoneAt: true, km: true, roadKm: true, finalFare: true, offeredFare: true,
      pickupLat: true, pickupLng: true, dropLat: true, dropLng: true,
      fareBreakdown: true, meterM: true, meterLat: true, meterLng: true, meterAt: true,
      dropReachedAt: true, extraM: true, extraLat: true, extraLng: true, extraAt: true, extraPath: true,
      stops: { orderBy: { order: "asc" }, select: { id: true, type: true, reachedAt: true, breakMinutes: true, place: { select: { lat: true, lng: true } } } },
    },
  });
  for (const r of rides) {
    if (r.status !== "STARTED") continue;
    // the meter runs until the passenger's "Trip finished"
    const meter = r.passengerDoneAt ? null : trackMeter(r, { ...here, at: new Date() });
    if (meter) {
      // meterAt: two reports at once must not both add the same metres
      await db.ride.updateMany({ where: { id: r.id, status: "STARTED", meterAt: r.meterAt }, data: { ...meter, drivenPath: { push: [here.lat, here.lng] } } });
      // once per kilometre: the routing servers are free and shared
      if (Math.floor((meter.meterM ?? 0) / 1000) > Math.floor((r.meterM ?? 0) / 1000)) after(() => saveRoad(r.id, "driven"));
      Object.assign(r, meter);
    }
    const open = r.stops.filter((s) => s.type === "STOP" && !s.reachedAt);
    const reached = open.filter((s) => haversineKm(here, s.place) <= REACHED_KM).map((s) => s.id);
    if (reached.length) await db.rideStop.updateMany({ where: { id: { in: reached } }, data: { reachedAt: new Date() } });
    // the drop-off counts only after every stop: a round trip starts where it ends
    if (!open.length) await countExtra(r, here);
  }
  return rides.length > 0;
}

type TrackedRide = Parameters<typeof extraOfRide>[0] & Parameters<typeof meterOfRide>[0] & ExtraState & Parameters<typeof stopPoint>[0] & { id: string; extraPath: number[]; passengerId: string; passengerDoneAt: Date | null; stops: { place: LatLng }[] };

/** Metres driven past the drop-off, until the passenger's "Trip finished". The passenger is told once, when it starts. */
async function countExtra(r: TrackedRide, here: LatLng & { accuracy: number | null }) {
  const last = r.stops.length - 1;
  if (r.tripType === "HOURLY" || last < 1 || r.passengerDoneAt) return;
  const { extraFreeM } = await getSettings();
  const fix = { ...here, at: new Date() }, drop = stopPoint(r, last, last + 1, r.stops[last].place);
  const next = trackExtra(r, fix, drop, extraFreeM);
  // at the drop-off (again): the line on the map starts from here. A cleared count starts a new line
  const near = nearPath(next ? [] : r.extraPath, fix, drop, extraFreeM);
  if (!next) {
    if (near) await db.ride.updateMany({ where: { id: r.id, status: "STARTED" }, data: { ...NO_EXTRA_PATH, extraPath: near } });
    return;
  }
  const { count } = await db.ride.updateMany({
    where: { id: r.id, status: "STARTED" },
    // each counted position is kept as proof; coming back to the drop-off clears the path with the count
    data: { ...next, ...(next.extraM ? { extraPath: { push: [here.lat, here.lng] } } : { ...NO_EXTRA_PATH, extraPath: near ?? [] }) },
  });
  if (count && next.extraM) after(() => saveRoad(r.id, "extra"));
  if (!count || r.extraM || !next.extraM) return;
  const type = "EXTRA_DISTANCE";
  if (await db.notification.findFirst({ where: { rideId: r.id, type }, select: { id: true } })) return;
  const added = await db.rideExtension.findMany({ where: { rideId: r.id, status: "ACCEPTED" }, select: { kind: true, status: true, amount: true } });
  const moved = { ...r, extraM: next.extraM };
  const metered = meterOfRide(moved);
  const extra = metered ? metered.extra : extraOfRide(moved, added);
  if (!extra) return;
  await notify({
    userId: r.passengerId,
    rideId: r.id,
    type,
    title: "You're going past your drop-off",
    body: `${metered ? "Every kilometre driven is added to your fare." : `Extra distance is added to your fare at ${sar(extra.perKm)} per km, the price of your trip.`} It stops when your chauffeur ends the trip.`,
    url: `/ride/${r.id}`,
  });
}

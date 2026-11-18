import "server-only";
import { db } from "@/lib/db";
import { getSettings, type DispatchSettings } from "@/lib/settings";
import { haversineKm, inTimeWindow, ksaClock, pointToPolyline } from "@/lib/geo";
import { notifyMany } from "@/lib/notify";
import { parseJSON } from "@/lib/utils";
import type { Prisma } from "@prisma/client";

// Bookings go to the admin panel first. This module ranks drivers for the
// admin (active first, best rating first) and keeps stale bookings tidy.

const driverInclude = {
  user: true,
  currentPlace: true,
  category: true,
  routes: { where: { active: true }, include: { points: { include: { place: true }, orderBy: { order: "asc" } } } },
} satisfies Prisma.DriverProfileInclude;

const rideInclude = {
  stops: { include: { place: true }, orderBy: { order: "asc" } },
} satisfies Prisma.RideInclude;

export type MatchDriver = Prisma.DriverProfileGetPayload<{ include: typeof driverInclude }>;
export type MatchRide = Prisma.RideGetPayload<{ include: typeof rideInclude }>;

export const BUSY_STATUSES = ["ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"] as const;

/** Can this driver's car serve the booking (city, seats, category, women-only)? AC and extra services are no longer chauffeur choices. */
export function eligibility(driver: MatchDriver, ride: MatchRide): string | null {
  if (driver.verification !== "APPROVED") return "Not verified";
  if (driver.user.status !== "ACTIVE") return "Account suspended";
  // chauffeurs without a city serve all of Saudi Arabia
  if (driver.user.cityId && driver.user.cityId !== ride.cityId) return "Different city";
  if (driver.seats < ride.seats) return `Only ${driver.seats} seats`;
  if (ride.categoryId && driver.categoryId !== ride.categoryId) return "Different car type";
  if (ride.womenOnly && driver.user.gender !== "FEMALE") return "Women-only ride";
  return null;
}

/** Does any of the driver's routes cover pickup → final drop-off, in the forward direction, at that time? */
export function routeMatches(driver: MatchDriver, ride: Pick<MatchRide, "stops" | "scheduledAt">, s: DispatchSettings, now = new Date()): boolean {
  const pickup = ride.stops[0]?.place;
  const drop = ride.stops[ride.stops.length - 1]?.place;
  if (!pickup || !drop) return false;
  const { day, hhmm } = ksaClock(ride.scheduledAt ?? now);
  return driver.routes.some((route) => {
    const days = parseJSON<number[]>(route.days, []);
    if (!days.includes(day) || !inTimeWindow(hhmm, route.startTime, route.endTime)) return false;
    const line = route.points.map((p) => p.place);
    const a = pointToPolyline(pickup, line);
    const b = pointToPolyline(drop, line);
    return a.distanceKm <= s.routeRadiusKm && b.distanceKm <= s.routeRadiusKm && b.alongKm >= a.alongKm;
  });
}

export type DriverSuggestion = {
  userId: string;
  profileId: string;
  name: string;
  phone: string | null;
  photo: string | null;
  gender: string | null;
  rating: number;
  ratingCount: number;
  availability: string;
  currentArea: string | null;
  areaLat: number | null;
  areaLng: number | null;
  car: string;
  plate: string | null;
  category: string | null;
  seats: number;
  hasAC: boolean;
  matchType: "ROUTE" | "NEAR" | "CITY";
  distanceKm: number | null;
  routes: string[];
  conflicts: { rideId: string; at: Date | null; status: string }[];
  declinedThisRide: boolean;
  ineligible: string | null;
  completedRides: number;
};

const AVAIL_ORDER: Record<string, number> = { ONLINE: 0, ON_TRIP: 1, OFFLINE: 2 };

/**
 * Drivers for the admin to choose from: active drivers first, then best rating
 * (rated drivers before new ones), then route match and distance.
 */
export async function rankDriversForRide(rideId: string): Promise<DriverSuggestion[]> {
  const ride = await db.ride.findUnique({ where: { id: rideId }, include: { ...rideInclude, assignments: true } });
  if (!ride) return [];
  const s = await getSettings();
  const drivers = await db.driverProfile.findMany({
    where: { verification: "APPROVED", user: { OR: [{ cityId: ride.cityId }, { cityId: null }], status: "ACTIVE" } },
    include: driverInclude,
  });
  const pickupAt = (ride.scheduledAt ?? ride.createdAt).getTime();
  const windowMs = (ride.minutes + 60) * 60_000;
  const busy = await db.ride.findMany({
    where: {
      driverId: { in: drivers.map((d) => d.userId) },
      status: { in: [...BUSY_STATUSES] },
      id: { not: ride.id },
    },
    select: { id: true, driverId: true, scheduledAt: true, minutes: true, status: true },
  });
  const completed = await db.ride.groupBy({ by: ["driverId"], where: { status: "COMPLETED", driverId: { in: drivers.map((d) => d.userId) } }, _count: true });
  const declined = new Set(ride.assignments.filter((a) => a.status === "DECLINED" || a.status === "EXPIRED").map((a) => a.driverId));
  const pickup = ride.stops[0]?.place;

  const list: DriverSuggestion[] = drivers.map((d) => {
    const dist = d.currentPlace && pickup ? Math.round(haversineKm(d.currentPlace, pickup) * 10) / 10 : null;
    const onRoute = routeMatches(d, ride, s);
    const conflicts = busy
      .filter((b) => b.driverId === d.userId)
      .filter((b) => {
        if (b.status === "DRIVER_ARRIVED" || b.status === "STARTED") return pickupAt - Date.now() < windowMs;
        const t = (b.scheduledAt ?? new Date()).getTime();
        return Math.abs(t - pickupAt) < Math.max(windowMs, (b.minutes + 60) * 60_000);
      })
      .map((b) => ({ rideId: b.id, at: b.scheduledAt, status: b.status }));
    return {
      userId: d.userId,
      profileId: d.id,
      name: d.user.name,
      phone: d.user.phone,
      photo: d.user.photo,
      gender: d.user.gender,
      rating: d.user.avgRating,
      ratingCount: d.user.ratingCount,
      availability: d.availability,
      currentArea: d.currentPlace?.nameEn ?? null,
      areaLat: d.currentPlace?.lat ?? null,
      areaLng: d.currentPlace?.lng ?? null,
      car: `${d.carColor ?? ""} ${d.carMake ?? ""} ${d.carModel ?? ""}`.trim(),
      plate: d.plateNumber,
      category: d.category?.name ?? null,
      seats: d.seats,
      hasAC: d.hasAC,
      matchType: onRoute ? "ROUTE" : dist != null && dist <= s.nearKm ? "NEAR" : "CITY",
      distanceKm: dist,
      routes: d.routes.map((r) => r.points.map((p) => p.place.nameEn).join(" → ")),
      conflicts,
      declinedThisRide: declined.has(d.userId),
      ineligible: eligibility(d, ride),
      completedRides: completed.find((c) => c.driverId === d.userId)?._count ?? 0,
    };
  });

  const matchRank = { ROUTE: 0, NEAR: 1, CITY: 2 };
  list.sort(
    (a, b) =>
      Number(!!a.ineligible) - Number(!!b.ineligible) ||
      (AVAIL_ORDER[a.availability] ?? 3) - (AVAIL_ORDER[b.availability] ?? 3) ||
      Number(a.ratingCount === 0) - Number(b.ratingCount === 0) ||
      b.rating - a.rating ||
      b.ratingCount - a.ratingCount ||
      matchRank[a.matchType] - matchRank[b.matchType] ||
      (a.distanceKm ?? 999) - (b.distanceKm ?? 999),
  );
  return list;
}

export async function notifyAdmins(title: string, body: string, url: string, rideId?: string, type = "ADMIN_ALERT") {
  const admins = await db.user.findMany({ where: { role: { in: ["ADMIN", "SUPER_ADMIN"] }, status: "ACTIVE" }, select: { id: true } });
  await notifyMany(admins.map((a) => ({ userId: a.id, rideId: rideId ?? null, type, title, body, url })));
}

let lastSweep = 0;

/**
 * Housekeeping, safe to call often (throttled):
 * - assignments the driver didn't answer in time go back to the admin queue
 * - bookings never confirmed by pickup time + 15 min expire
 * - drivers who closed the app go offline
 */
export async function sweepStale(force = false) {
  const nowMs = Date.now();
  if (!force && nowMs - lastSweep < 10_000) return;
  lastSweep = nowMs;
  const now = new Date(nowMs);
  const s = await getSettings();

  const late = await db.ride.findMany({
    where: { status: "ASSIGNED", assignedAt: { lt: new Date(nowMs - s.driverAcceptMin * 60_000) } },
    include: { driver: true },
  });
  for (const r of late) {
    await db.$transaction([
      db.assignment.updateMany({ where: { rideId: r.id, status: "PENDING" }, data: { status: "EXPIRED", respondedAt: now } }),
      db.ride.update({ where: { id: r.id }, data: { status: "OPEN", driverId: null, assignedAt: null } }),
    ]);
    if (r.driverId) {
      await notifyMany([{ userId: r.driverId, rideId: r.id, type: "ASSIGNMENT_EXPIRED", title: "Assignment expired", body: "You didn't respond in time, so the ride went back to the team.", url: "/driver" }]);
    }
    await notifyAdmins("Chauffeur didn't respond", `${r.driver?.name ?? "Chauffeur"} didn't accept in ${s.driverAcceptMin} min. Please assign another chauffeur.`, `/admin/bookings/${r.id}`, r.id);
  }

  const expired = await db.ride.findMany({
    where: { status: { in: ["OPEN", "ASSIGNED"] }, expiresAt: { lt: now } },
    select: { id: true, passengerId: true, driverId: true },
  });
  if (expired.length) {
    const ids = expired.map((r) => r.id);
    await db.ride.updateMany({ where: { id: { in: ids } }, data: { status: "EXPIRED" } });
    await db.assignment.updateMany({ where: { rideId: { in: ids }, status: "PENDING" }, data: { status: "CANCELLED", respondedAt: now } });
    await notifyMany(
      expired.map((r) => ({
        userId: r.passengerId,
        rideId: r.id,
        type: "RIDE_EXPIRED",
        title: "Booking expired",
        body: "Sorry, we couldn't confirm a chauffeur before your pickup time. Please book again.",
        url: `/ride/${r.id}`,
      })),
    );
  }

  // booked time is up (hourly hours / trip estimate + extensions): ask both once whether the trip is finished
  const started = await db.ride.findMany({
    where: { status: "STARTED", startedAt: { not: null } },
    select: { id: true, passengerId: true, driverId: true, startedAt: true, minutes: true, passengerDoneAt: true },
  });
  const timeUp = started.filter((r) => !r.passengerDoneAt && r.startedAt && r.startedAt.getTime() + r.minutes * 60_000 <= nowMs);
  if (timeUp.length) {
    const told = new Set(
      (await db.notification.findMany({ where: { rideId: { in: timeUp.map((r) => r.id) }, type: "BOOKED_TIME_UP" }, select: { rideId: true } })).map((n) => n.rideId),
    );
    const fresh = timeUp.filter((r) => !told.has(r.id));
    if (fresh.length) {
      await notifyMany(
        fresh.flatMap((r) => [
          {
            userId: r.passengerId,
            rideId: r.id,
            type: "BOOKED_TIME_UP",
            title: "Your booked time is up. Is your trip finished?",
            body: `Tap "Trip finished" on the ride page. If the trip goes on, overtime is charged after ${s.overtimeGraceMin} free minutes.`,
            url: `/ride/${r.id}`,
          },
          ...(r.driverId
            ? [{ userId: r.driverId, rideId: r.id, type: "BOOKED_TIME_UP", title: "Booked time is up", body: `End the trip if it's finished. Otherwise overtime is counted after ${s.overtimeGraceMin} free minutes.`, url: `/driver/ride/${r.id}` }]
            : []),
        ]),
      );
    }
  }

  const cutoff = new Date(nowMs - s.offlineAfterMin * 60_000);
  await db.driverProfile.updateMany({
    where: { availability: "ONLINE", OR: [{ lastSeenAt: { lt: cutoff } }, { lastSeenAt: null }] },
    data: { availability: "OFFLINE" },
  });
}

/** Counts shown to passengers when booking: active drivers in the city / on this route / near pickup. */
export async function activeDriverCounts(cityId: string, pickupId?: string | null, dropId?: string | null) {
  await sweepStale();
  const s = await getSettings();
  const drivers = await db.driverProfile.findMany({
    where: { verification: "APPROVED", availability: "ONLINE", user: { OR: [{ cityId }, { cityId: null }], status: "ACTIVE" } },
    include: driverInclude,
  });
  let onRoute = 0;
  let near = 0;
  if (pickupId && dropId) {
    const places = await db.place.findMany({ where: { id: { in: [pickupId, dropId] } } });
    const pickup = places.find((p) => p.id === pickupId);
    const drop = places.find((p) => p.id === dropId);
    if (pickup && drop) {
      const trip = { stops: [{ place: pickup }, { place: drop }], scheduledAt: null } as unknown as MatchRide;
      for (const d of drivers) {
        if (routeMatches(d, trip, s)) onRoute++;
        if (d.currentPlace && haversineKm(d.currentPlace, pickup) <= s.nearKm) near++;
      }
    }
  }
  return { city: drivers.length, onRoute, near };
}

export type CategoryAvailability = Record<string, { total: number; free: number }>;

/**
 * Live availability per car category for a trip at `pickupAt` lasting `minutes`:
 * approved, active chauffeurs of that category who serve the city (or all of Saudi Arabia) and
 * have no assigned/accepted/ongoing ride overlapping that time (same rule as the admin suggestions).
 * Offline chauffeurs never count: when all of a car type are offline it shows "Busy".
 */
export async function categoryAvailability(cityId: string, pickupAt: Date, minutes: number): Promise<CategoryAvailability> {
  await sweepStale();
  const drivers = await db.driverProfile.findMany({
    where: { verification: "APPROVED", categoryId: { not: null }, user: { OR: [{ cityId }, { cityId: null }], status: "ACTIVE" } },
    select: { userId: true, categoryId: true, availability: true },
  });
  const at = pickupAt.getTime();
  const windowMs = (minutes + 60) * 60_000;
  const busy = await db.ride.findMany({
    where: { driverId: { in: drivers.map((d) => d.userId) }, status: { in: [...BUSY_STATUSES] } },
    select: { driverId: true, scheduledAt: true, minutes: true, status: true },
  });
  const busyIds = new Set(
    busy
      .filter((b) => {
        if (b.status === "DRIVER_ARRIVED" || b.status === "STARTED") return at - Date.now() < windowMs;
        const t = (b.scheduledAt ?? new Date()).getTime();
        return Math.abs(t - at) < Math.max(windowMs, (b.minutes + 60) * 60_000);
      })
      .map((b) => b.driverId),
  );
  const out: CategoryAvailability = {};
  for (const d of drivers) {
    const slot = (out[d.categoryId!] ??= { total: 0, free: 0 });
    slot.total++;
    // Only chauffeurs on duty count (online, or on a trip that doesn't clash). Offline = busy, so when every
    // chauffeur of a car type is offline that car shows "Busy" and can't be booked (createRide checks this too).
    if (!busyIds.has(d.userId) && d.availability !== "OFFLINE") slot.free++;
  }
  return out;
}

/* ---------- Admin mode off: bookings offered straight to chauffeurs of the same car type ---------- */

/** True while every new booking waits in the admin panel (the bookings switch is on). */
export async function adminDispatchOn() {
  return (await getSettings()).adminDispatch !== 0;
}

/**
 * Open bookings this chauffeur may take while admin mode is off: same car type (Economy → Economy, Business →
 * Business, SUV → SUV), city, seats and women-only rules. Offline chauffeurs get none; taking one doesn't hide the rest.
 */
export async function offerIdsForDriver(userId: string): Promise<string[]> {
  const s = await getSettings();
  if (s.adminDispatch !== 0) return [];
  const d = await db.driverProfile.findUnique({ where: { userId }, include: driverInclude });
  if (!d || d.verification !== "APPROVED" || d.availability === "OFFLINE") return [];
  const rides = await db.ride.findMany({
    where: { status: "OPEN", driverId: null, expiresAt: { gt: new Date() }, OR: [{ categoryId: d.categoryId ?? undefined }, { categoryId: null }] },
    include: rideInclude,
    orderBy: { scheduledAt: "asc" },
    take: 30,
  });
  return rides.filter((r) => !eligibility(d, r)).map((r) => r.id);
}

/** Chauffeurs to tell about a new open booking (active, same car type and city, eligible). */
export async function offerDriversFor(rideId: string): Promise<string[]> {
  const ride = await db.ride.findUnique({ where: { id: rideId }, include: rideInclude });
  if (!ride) return [];
  const drivers = await db.driverProfile.findMany({
    where: {
      verification: "APPROVED",
      availability: { in: ["ONLINE", "ON_TRIP"] },
      ...(ride.categoryId ? { categoryId: ride.categoryId } : {}),
      user: { OR: [{ cityId: ride.cityId }, { cityId: null }], status: "ACTIVE" },
    },
    include: driverInclude,
  });
  return drivers.filter((d) => !eligibility(d, ride)).map((d) => d.userId);
}

/** A ride of this chauffeur's that would clash with a pickup at `at` lasting `minutes` (same window as the admin view). */
export async function clashingRide(userId: string, at: Date, minutes: number, exceptId?: string) {
  const busy = await db.ride.findMany({
    where: { driverId: userId, status: { in: [...BUSY_STATUSES] }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true, scheduledAt: true, minutes: true, status: true },
  });
  const t0 = at.getTime();
  const windowMs = (minutes + 60) * 60_000;
  return (
    busy.find((b) => {
      if (b.status === "DRIVER_ARRIVED" || b.status === "STARTED") return t0 - Date.now() < windowMs;
      const t = (b.scheduledAt ?? new Date()).getTime();
      return Math.abs(t - t0) < Math.max(windowMs, (b.minutes + 60) * 60_000);
    }) ?? null
  );
}

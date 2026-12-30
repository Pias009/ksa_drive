import { pinnedLabel, stopPoint } from "@/lib/stop-point";
import "server-only";
import { db } from "@/lib/db";
import { sweepStale } from "@/lib/dispatch";
import { drivenLine, extraLine, extraOfRide, type ExtraDistance } from "@/lib/extra-distance";
import { meterOfRide, meterQuote, type Metered } from "@/lib/meter";
import { getSettings } from "@/lib/settings";
import { arrivalMode, RIDE_STATUS_LABEL } from "@/lib/constants";
import { parseJSON } from "@/lib/utils";
import { extensionLabel, overtimeOf, WAIT_OPTIONS } from "@/lib/ride-extension";
import type { CurrentUser } from "@/lib/auth";

const CONTACT_STATUSES = ["ACCEPTED", "DRIVER_ARRIVED", "STARTED"];

/** Role-aware JSON for the live ride screens. Phone numbers only after the driver accepts. */
export async function getRideView(rideId: string, user: CurrentUser) {
  await sweepStale();
  const ride = await loadRide(rideId);
  if (!ride) return null;
  const isPassenger = ride.passengerId === user.id;
  const isDriver = ride.driverId === user.id || ride.assignments.some((a) => a.driverId === user.id);
  if (!isPassenger && !isDriver) return null;

  const s = await getSettings();
  const contactsOpen = CONTACT_STATUSES.includes(ride.status);
  const services = await db.service.findMany();
  const svcLabel = (k: string) => services.find((x) => x.key === k)?.label ?? k;
  const pickupPlace = ride.pickupPlace ?? ride.stops[0]?.place;

  // overtime: live while the trip is on, from the saved breakdown once it ended
  const liveOt = ride.status === "STARTED" ? await overtimeOf(ride, new Date()) : null;
  const savedOt = parseJSON<{ overtime?: { overMin: number; graceMin: number; chargedMin: number; perMin: number; charge: number; bookedEndAt: string } | null }>(ride.fareBreakdown, {}).overtime ?? null;

  // the meter: live while the trip is on, as charged once it ended
  const meter = ride.status === "STARTED" ? meterOfRide(ride) : (parseJSON<{ driven?: Metered | null }>(ride.fareBreakdown, {}).driven ?? null);

  const base = {
    id: ride.id,
    status: ride.status,
    statusLabel: RIDE_STATUS_LABEL[ride.status],
    tripType: ride.tripType,
    city: ride.city.nameEn,
    km: ride.km,
    minutes: ride.minutes,
    breakMinutes: ride.breakMinutes,
    seats: ride.seats,
    acRequired: ride.acRequired,
    womenOnly: ride.womenOnly,
    category: ride.category?.name ?? null,
    services: parseJSON<string[]>(ride.services, []).map(svcLabel),
    note: ride.note,
    arrival: arrivalView(ride),
    scheduledAt: ride.scheduledAt,
    createdAt: ride.createdAt,
    fare: {
      recommended: ride.recommendedFare,
      min: ride.minFare,
      max: ride.maxFare,
      offered: ride.offeredFare,
      final: ride.finalFare,
    },
    /** Paid by the kilometres driven: until the trip ends `fare` is an estimate. */
    metered: meterQuote(ride) != null && (ride.meterAt != null || !["STARTED", "COMPLETED"].includes(ride.status)),
    /** Kilometres driven and their price, so far or as charged (null before the start, and for trips without a meter). */
    meter: meter && { km: meter.km, bookedKm: meter.bookedKm, fare: meter.fare, gps: meter.gps },
    stops: ride.stops.map((st, i) => ({
      order: st.order,
      type: st.type,
      name: st.place.nameEn,
      nameAr: st.place.nameAr,
      /** road · landmark of the passenger's pin (pickup / drop-off), shown instead of the saved place name */
      spot: pinnedLabel(ride, i, ride.stops.length),
      breakMinutes: st.breakMinutes,
      // exact pickup / drop-off pins when the passenger set them
      lat: stopPoint(ride, i, ride.stops.length, st.place).lat,
      lng: stopPoint(ride, i, ride.stops.length, st.place).lng,
    })),
    pickup: {
      place: pickupPlace?.nameEn ?? null,
      note: ride.pickupNote,
      lat: ride.pickupLat,
      lng: ride.pickupLng,
      mapsUrl:
        ride.pickupLat != null && ride.pickupLng != null
          ? `https://www.google.com/maps?q=${ride.pickupLat},${ride.pickupLng}`
          : pickupPlace
            ? `https://www.google.com/maps?q=${pickupPlace.lat},${pickupPlace.lng}`
            : null,
    },
    timeline: {
      createdAt: ride.createdAt,
      assignedAt: ride.assignedAt,
      acceptedAt: ride.acceptedAt,
      arrivedAt: ride.arrivedAt,
      startedAt: ride.startedAt,
      completedAt: ride.completedAt,
      cancelledAt: ride.cancelledAt,
    },
    cancelReason: ride.cancelReason,
    /** Waiting time and charge added when the trip ended (null before, or for older trips). */
    waiting: parseJSON<{ waiting?: { waitedMin: number; chargedMin: number; perMin: number; charge: number } }>(ride.fareBreakdown, {}).waiting ?? null,
    tripFare: parseJSON<{ tripFare?: number }>(ride.fareBreakdown, {}).tripFare ?? ride.finalFare ?? ride.offeredFare,
    receiptUrl: ride.status === "COMPLETED" ? `/api/rides/${ride.id}/receipt` : null,
    /** Trip extensions asked for during the trip (newest last); accepted amounts are added when the trip ends. */
    extensions: ride.extensions.map((e) => ({ id: e.id, kind: e.kind, label: extensionLabel(e), amount: e.amount, status: e.status, createdAt: e.createdAt })),
    /** Booked time, free minutes and overtime so far (null before the trip starts / for older trips). */
    overtime: liveOt
      ? { bookedEndAt: liveOt.bookedEndAt, graceMin: liveOt.graceMin, perMin: liveOt.perMin, overMin: liveOt.overMin, chargedMin: liveOt.chargedMin, charge: liveOt.charge, stepMin: liveOt.stepMin, stepCharge: liveOt.stepCharge }
      : savedOt
        ? { ...savedOt, bookedEndAt: new Date(savedOt.bookedEndAt) }
        : null,
    /** Metres driven past the drop-off and their charge: so far while on the trip, then as charged. Null when none. */
    extra: ride.status === "STARTED" ? (meter ? meter.extra : extraOfRide(ride, ride.extensions)) : (parseJSON<{ extra?: ExtraDistance | null }>(ride.fareBreakdown, {}).extra ?? null),
    /** Where the car drove past the drop-off, [lat, lng] in order; empty when nothing was. */
    extraPath: extraLine(ride),
    /** The road driven from start to end, [lat, lng] in order; only once the trip ended. */
    drivenPath: ride.status === "COMPLETED" ? drivenLine(ride) : [],
    /** The fare confirmed before the trip (null for trips that ended before it was kept): the end page counts from it. */
    agreedFare: ride.status === "COMPLETED" ? (parseJSON<{ agreed?: number }>(ride.fareBreakdown, {}).agreed ?? null) : (ride.finalFare ?? ride.offeredFare),
    passengerDoneAt: ride.passengerDoneAt,
    extensionsTotal: Math.round(ride.extensions.filter((e) => e.status === "ACCEPTED").reduce((a, e) => a + e.amount, 0) * 100) / 100,
    myRating: ride.ratings.find((r) => r.fromUserId === user.id) ?? null,
  };

  if (isPassenger) {
    const d = ride.driver;
    return {
      ...base,
      role: "passenger" as const,
      driver: d && ride.status !== "OPEN" ? driverCard(d, svcLabel, contactsOpen) : null,
      // what the passenger may add while the trip is on
      extend:
        ride.status === "STARTED" && !ride.passengerDoneAt
          ? {
              cityId: ride.cityId,
              hourly: ride.tripType === "HOURLY",
              hoursBooked: Math.round(ride.minutes / 60),
              maxHours: s.hourlyMaxHours,
              canAddStop: ride.stops.length - 1 < s.maxDestinations,
              waitOptions: [...WAIT_OPTIONS],
            }
          : null,
    };
  }

  const assigned = ride.driverId === user.id;
  const onTheWay = ride.status !== "ACCEPTED" || !!(await db.notification.findFirst({ where: { rideId: ride.id, type: "DRIVER_ON_THE_WAY" }, select: { id: true } }));
  return {
    ...base,
    role: "driver" as const,
    assigned,
    acceptBy: ride.status === "ASSIGNED" && ride.assignedAt ? new Date(ride.assignedAt.getTime() + s.driverAcceptMin * 60_000) : null,
    myAssignment: ride.assignments.filter((a) => a.driverId === user.id).at(-1)?.status ?? null,
    onTheWay,
    // "Arrived" distance: an exact pin uses the admin radius; a place without a pin counts with up to 2 km
    arriveRadiusM: ride.pickupLat != null ? s.arriveRadiusM : Math.max(s.arriveRadiusM, 2000),
    pickupPinned: ride.pickupLat != null,
    passenger: {
      name: ride.passenger.name,
      photo: ride.passenger.photo,
      rating: ride.passenger.avgRating,
      ratingCount: ride.passenger.ratingCount,
      phone: assigned && contactsOpen ? ride.passenger.phone : null,
    },
  };
}

type DriverUser = NonNullable<NonNullable<Awaited<ReturnType<typeof loadRide>>>["driver"]>;

function driverCard(d: DriverUser, svcLabel: (k: string) => string, withPhone: boolean) {
  const p = d.driver;
  return {
    id: d.id,
    name: d.name,
    photo: d.photo,
    rating: d.avgRating,
    ratingCount: d.ratingCount,
    gender: d.gender,
    phone: withPhone ? d.phone : null,
    car: p ? `${p.carColor ?? ""} ${p.carMake ?? ""} ${p.carModel ?? ""}`.trim() : "",
    year: p?.carYear ?? null,
    plate: p?.plateNumber ?? "",
    category: p?.category?.name ?? "",
    seats: p?.seats ?? 0,
    hasAC: p?.hasAC ?? false,
    services: parseJSON<string[]>(p?.services, []).map(svcLabel),
    currentArea: p?.currentPlace?.nameEn ?? null,
  };
}

function loadRide(id: string) {
  return db.ride.findUnique({
    where: { id },
    include: {
      city: true,
      category: true,
      pickupPlace: true,
      passenger: true,
      driver: { include: { driver: { include: { category: true, currentPlace: true } } } },
      stops: { include: { place: true }, orderBy: { order: "asc" } },
      extensions: { include: { place: { select: { nameEn: true } } }, orderBy: { createdAt: "asc" } },
      assignments: { orderBy: { createdAt: "asc" } },
      ratings: true,
    },
  });
}

export type RideView = NonNullable<Awaited<ReturnType<typeof getRideView>>>;

/** "Arriving by flight SV 1022 at 14:30, T1 Gate 4" details for the driver; null when not given. */
export function arrivalView(r: { arrivalMode: string | null; arrivalRef: string | null; arrivalAt: Date | null; arrivalInfo: string | null }) {
  const m = arrivalMode(r.arrivalMode);
  if (!m) return null;
  return { mode: m.key, label: m.label, icon: m.icon, refLabel: m.refLabel, ref: r.arrivalRef, at: r.arrivalAt, info: r.arrivalInfo };
}
export type ArrivalView = NonNullable<ReturnType<typeof arrivalView>>;

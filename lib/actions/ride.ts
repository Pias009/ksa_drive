"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { authUser } from "@/lib/auth";
import { adminDispatchOn, categoryAvailability, clashingRide, notifyAdmins, offerDriversFor, offerIdsForDriver } from "@/lib/dispatch";
import { haversineKm } from "@/lib/geo";
import { extraOfRide, metresText, NO_EXTRA, NO_EXTRA_PATH } from "@/lib/extra-distance";
import { splitFare } from "@/lib/fare";
import { meterOfRide, meterSawEnd, meterStart } from "@/lib/meter";
import { notify, notifyMany } from "@/lib/notify";
import { quoteTrip } from "@/lib/quote";
import { allInRiyadh } from "@/lib/riyadh";
import { unratedRide } from "@/lib/ride-rules";
import { saveRoad } from "@/lib/extra-road";
import { saveRoadKm } from "@/lib/road-distance";
import { labelSpot } from "@/lib/spot";
import { extensionLabel, overtimeOf, priceExtension, waitRatePerMin, type ExtensionInput } from "@/lib/ride-extension";
import { getFareConfig, getSettings } from "@/lib/settings";
import { fmtDateTime, leadLabel, sar } from "@/lib/utils";
import { safe, type ActionState } from "@/lib/action-state";

const ACTIVE = ["OPEN", "ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"] as const;

const createSchema = z.object({
  tripType: z.enum(["STANDARD", "RIYADH_DISTRICT", "HOURLY"]),
  placeIds: z.array(z.string().min(1)).min(1),
  // hourly chauffeur: hours booked (only the pickup place is sent)
  hours: z.number().int().min(1).max(24).optional(),
  breaks: z.array(z.number().int().min(0).max(240)),
  offeredFare: z.number().positive(),
  seats: z.number().int().min(1).max(14),
  categoryId: z.string().nullable(),
  acRequired: z.boolean(),
  womenOnly: z.boolean(),
  services: z.array(z.string()),
  note: z.string().max(300).optional(),
  // pickup time: "in N minutes" (quick options) or an exact time
  when: z.union([z.object({ inMinutes: z.number().int().min(1).max(7 * 24 * 60) }), z.object({ at: z.string() })]),
  // exact pickup point the passenger pinned on the map (never read from GPS)
  pickupPoint: z.object({ lat: z.number().min(16).max(33), lng: z.number().min(34).max(56) }).nullable().optional(),
  dropPoint: z.object({ lat: z.number().min(16).max(33), lng: z.number().min(34).max(56) }).nullable().optional(),
  // passenger is arriving by flight / train / bus / boat: tells the driver where and when to meet
  arrival: z
    .object({
      mode: z.enum(["FLIGHT", "TRAIN", "BUS", "BOAT"]),
      ref: z.string().trim().max(40),
      at: z.string().nullable(),
      info: z.string().trim().max(120),
    })
    .nullable()
    .optional(),
});

export type CreateRideInput = z.infer<typeof createSchema>;

export async function createRide(input: CreateRideInput): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser(["PASSENGER"]);
    const d = createSchema.parse(input);
    const s = await getSettings();
    const isHourly = d.tripType === "HOURLY";
    if (isHourly && !(await getSettings()).hourlyEnabled) throw new Error("Hourly booking isn't available right now.");
    if (isHourly ? d.placeIds.length !== 1 || !d.hours : d.placeIds.length < 2) {
      throw new Error(isHourly ? "Choose a pickup place and how many hours." : "Choose pickup and at least one destination.");
    }
    if (d.placeIds.length - 1 > s.maxDestinations) throw new Error(`You can add up to ${s.maxDestinations} destinations.`);
    for (let i = 1; i < d.placeIds.length; i++) {
      if (d.placeIds[i] === d.placeIds[i - 1]) throw new Error("Two stops in a row can't be the same place.");
    }
    if (await unratedRide(user.id)) throw new Error("Please rate your last ride before booking a new one.");
    const active = await db.ride.findFirst({ where: { passengerId: user.id, status: { in: [...ACTIVE] } } });
    if (active) throw new Error("You already have an active booking.");
    if (d.womenOnly && user.gender !== "FEMALE") throw new Error("Women-only rides are for female passengers.");

    const isDistrict = d.tripType === "RIYADH_DISTRICT";
    if (isDistrict && !(await allInRiyadh(d.placeIds))) throw new Error("For a ride inside Riyadh, every stop must be a place in Riyadh.");
    const cities = await db.place.findMany({ where: { id: { in: d.placeIds } }, select: { cityId: true }, distinct: ["cityId"] });
    const intercity = !isDistrict && cities.length > 1;
    const minLead = isDistrict ? s.riyadhMinLeadMin : isHourly ? s.hourlyMinLeadMin : intercity ? s.intercityMinLeadMin : s.minLeadMin;

    const now = Date.now();
    const scheduledAt = "inMinutes" in d.when ? new Date(now + d.when.inMinutes * 60_000) : new Date(d.when.at);
    if (Number.isNaN(scheduledAt.getTime())) throw new Error("Choose a pickup time.");
    const leadMin = (scheduledAt.getTime() - now) / 60_000;
    if (leadMin < minLead - 1) {
      throw new Error(
        isDistrict
          ? `Rides inside Riyadh must be booked at least ${leadLabel(minLead)} before pickup.`
          : isHourly
            ? `Hourly bookings must be made at least ${leadLabel(minLead)} before pickup.`
            : intercity
              ? `City to city trips must be booked at least ${leadLabel(minLead)} before pickup.`
              : `Trips must be booked at least ${leadLabel(minLead)} before pickup.`,
      );
    }
    if (leadMin > 7 * 24 * 60) throw new Error("You can book up to 7 days ahead.");

    let arrivalAt: Date | null = null;
    if (d.arrival?.at) {
      arrivalAt = new Date(d.arrival.at);
      if (Number.isNaN(arrivalAt.getTime())) throw new Error("Check the arrival time.");
      if (arrivalAt.getTime() > scheduledAt.getTime() + 60_000) throw new Error("Pickup time must be after your arrival time.");
    }
    if (d.arrival && !d.arrival.ref) throw new Error("Add your flight, train, bus or boat number so the chauffeur can find you.");

    const q = await quoteTrip({ placeIds: d.placeIds, breaks: d.breaks, categoryId: d.categoryId, at: scheduledAt, pickupPoint: d.pickupPoint ?? null, dropPoint: isHourly ? null : d.dropPoint ?? null, hours: isHourly ? d.hours : null });
    // hourly bookings are a fixed price (rate × hours × car type); other trips can offer any amount from the minimum up
    const fare = d.tripType === "HOURLY" ? q.recommended : Math.round(d.offeredFare);
    if (fare < q.min) throw new Error(`Your fare must be at least ${sar(q.min)}.`);
    // only car types with a free chauffeur at that time can be booked
    if (d.categoryId) {
      const free = (await categoryAvailability(q.cityId, scheduledAt, q.minutes))[d.categoryId]?.free ?? 0;
      if (free === 0) {
        const cat = await db.carCategory.findUnique({ where: { id: d.categoryId }, select: { name: true } });
        throw new Error(`All ${cat?.name ?? "cars of that type"} cars are busy now. Try booking another car.`);
      }
    }
    const last = d.placeIds.length - 1;
    // road · landmark · neighbourhood of the pinned spots, so the chauffeur can find them
    const dropPoint = isHourly ? null : d.dropPoint ?? null;
    const [pickupLabel, dropLabel] = await Promise.all([labelSpot(d.pickupPoint), labelSpot(dropPoint)]);

    const ride = await db.ride.create({
      data: {
        passengerId: user.id,
        cityId: q.cityId,
        tripType: d.tripType,
        km: q.km,
        minutes: q.minutes,
        breakMinutes: q.breakMinutes,
        fareBreakdown: JSON.stringify(q),
        recommendedFare: q.recommended,
        minFare: q.min,
        maxFare: q.max,
        offeredFare: fare,
        seats: d.seats,
        categoryId: d.categoryId,
        acRequired: d.acRequired,
        womenOnly: d.womenOnly,
        services: JSON.stringify(d.services),
        note: d.note?.trim() || null,
        scheduledAt,
        expiresAt: new Date(scheduledAt.getTime() + 15 * 60_000),
        pickupPlaceId: d.placeIds[0],
        pickupLat: d.pickupPoint?.lat ?? null,
        pickupLng: d.pickupPoint?.lng ?? null,
        dropLat: isHourly ? null : d.dropPoint?.lat ?? null,
        dropLng: isHourly ? null : d.dropPoint?.lng ?? null,
        pickupNote: d.pickupPoint ? pickupLabel ?? "Exact spot pinned on map" : null,
        dropNote: dropPoint ? dropLabel : null,
        arrivalMode: d.arrival?.mode ?? null,
        arrivalRef: d.arrival?.ref || null,
        arrivalAt,
        arrivalInfo: d.arrival?.info || null,
        stops: {
          create: d.placeIds.map((placeId, order) => ({
            order,
            placeId,
            type: order === 0 ? "PICKUP" : order === last ? "DROPOFF" : "STOP",
            breakMinutes: order === 0 || order === last ? 0 : d.breaks[order] ?? 0,
          })),
        },
      },
      include: { stops: { include: { place: true }, orderBy: { order: "asc" } } },
    });
    after(() => saveRoadKm(ride.id));
    await db.place.updateMany({ where: { id: { in: d.placeIds } }, data: { usageCount: { increment: 1 } } });
    const leadText = Math.round(leadMin) < 60 ? `in ${Math.round(leadMin)} min` : fmtDateTime(scheduledAt);
    const routeText = isHourly ? `Hourly ${d.hours} h from ${ride.stops[0].place.nameEn}` : `${ride.stops[0].place.nameEn} → ${ride.stops[last].place.nameEn}`;
    const adminMode = await adminDispatchOn();
    if (!adminMode) {
      // admin mode off: offer it straight to active chauffeurs of the same car type
      const drivers = await offerDriversFor(ride.id);
      await notifyMany(
        drivers.map((userId) => ({ userId, rideId: ride.id, type: "NEW_OFFER", title: `New ride offer · ${sar(fare)}`, body: `${routeText} · pickup ${leadText}. Slide to accept on your home screen.`, url: "/driver" })),
      );
    }
    await notifyAdmins(
      adminMode ? `New booking · pickup ${leadText}` : `New booking sent to chauffeurs · pickup ${leadText}`,
      `${routeText} · ${sar(fare)} · ${user.name}.${d.arrival ? ` Arriving by ${d.arrival.mode.toLowerCase()} ${d.arrival.ref}.` : ""} ${adminMode ? "Assign a chauffeur." : "Offered to chauffeurs of this car type."}`,
      `/admin/bookings/${ride.id}`,
      ride.id,
      "NEW_BOOKING",
    );
    return { ok: "Booking received.", data: { rideId: ride.id } };
  });
}

/**
 * Admin mode off: a chauffeur slides to accept an open offer. The first chauffeur to accept gets the ride;
 * their other offers stay on screen.
 */
export async function acceptOffer(rideId: string): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser(["DRIVER"]);
    if (await adminDispatchOn()) throw new Error("The team is assigning rides right now. Wait for an assignment.");
    const ride = await db.ride.findUnique({ where: { id: rideId }, include: { stops: { include: { place: true }, orderBy: { order: "asc" } } } });
    if (!ride || ride.status !== "OPEN" || ride.driverId) throw new Error("Another chauffeur already took this ride.");
    if (!(await offerIdsForDriver(user.id)).includes(rideId)) throw new Error("This ride isn't available for your car type.");
    const clash = await clashingRide(user.id, ride.scheduledAt ?? new Date(), ride.minutes);
    if (clash) throw new Error(`It overlaps your ride at ${fmtDateTime(clash.scheduledAt)}.`);

    const cfg = await getFareConfig(ride.cityId);
    const split = splitFare(ride.offeredFare, cfg.vatOn, cfg.commissionPct);
    const now = new Date();
    // only succeeds if nobody took it in the meantime
    const taken = await db.ride.updateMany({
      where: { id: rideId, status: "OPEN", driverId: null },
      data: { status: "ACCEPTED", driverId: user.id, assignedAt: now, acceptedAt: now, finalFare: ride.offeredFare, vat: split.vat, commission: split.commission },
    });
    if (taken.count === 0) throw new Error("Another chauffeur already took this ride.");

    const car = user.driver ? `${user.driver.carMake ?? ""} ${user.driver.carModel ?? ""} · ${user.driver.plateNumber ?? ""}` : "";
    const route = `${ride.stops[0]?.place.nameEn} → ${ride.stops[ride.stops.length - 1]?.place.nameEn}`;
    await notify({
      userId: ride.passengerId,
      rideId,
      type: "RIDE_CONFIRMED",
      title: "Your chauffeur is confirmed ✔",
      body: `${user.name} (${car}) will pick you up ${fmtDateTime(ride.scheduledAt)}. Contact: ${user.phone}`,
      url: `/ride/${rideId}`,
    });
    await notifyAdmins("Chauffeur took a ride", `${user.name} accepted ${route} (auto offer).`, `/admin/rides/${rideId}`, rideId, "DRIVER_ACCEPTED");
    revalidatePath("/driver");
    return { ok: "Ride accepted. It's in your upcoming rides.", data: { rideId } };
  });
}

/** Chauffeur sets off to the pickup: the passenger is told, and the chauffeur's screen shows maps and contact. */
export async function driverOnTheWay(rideId: string): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser(["DRIVER"]);
    const ride = await db.ride.findUnique({ where: { id: rideId } });
    if (!ride || ride.driverId !== user.id) throw new Error("Ride not found.");
    if (ride.status !== "ACCEPTED") throw new Error("This ride isn't waiting for pickup.");
    const sent = await db.notification.findFirst({ where: { rideId, type: "DRIVER_ON_THE_WAY" } });
    if (!sent) {
      await notify({ userId: ride.passengerId, rideId, type: "DRIVER_ON_THE_WAY", title: "Your chauffeur is on the way 🚗", body: `${user.name} is heading to your pickup now.`, url: `/ride/${rideId}` });
    }
    return { ok: "Passenger told you're on the way." };
  });
}

/** Driver answers an admin assignment. */
export async function respondAssignment(rideId: string, accept: boolean, reason = ""): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser(["DRIVER"]);
    const ride = await db.ride.findUnique({ where: { id: rideId }, include: { passenger: true, stops: { include: { place: true }, orderBy: { order: "asc" } } } });
    if (!ride || ride.driverId !== user.id || ride.status !== "ASSIGNED") throw new Error("This assignment is no longer available.");
    const now = new Date();
    if (accept) {
      const cfg = await getFareConfig(ride.cityId);
      const split = splitFare(ride.offeredFare, cfg.vatOn, cfg.commissionPct);
      await db.$transaction([
        db.ride.update({ where: { id: rideId }, data: { status: "ACCEPTED", acceptedAt: now, finalFare: ride.offeredFare, vat: split.vat, commission: split.commission } }),
        db.assignment.updateMany({ where: { rideId, driverId: user.id, status: "PENDING" }, data: { status: "ACCEPTED", respondedAt: now } }),
      ]);
      const car = user.driver ? `${user.driver.carMake ?? ""} ${user.driver.carModel ?? ""} · ${user.driver.plateNumber ?? ""}` : "";
      await notify({
        userId: ride.passengerId,
        rideId,
        type: "RIDE_CONFIRMED",
        title: "Your chauffeur is confirmed ✔",
        body: `${user.name} (${car}) will pick you up ${fmtDateTime(ride.scheduledAt)}. Contact: ${user.phone}`,
        url: `/ride/${rideId}`,
      });
      await notifyAdmins("Chauffeur accepted", `${user.name} accepted ${ride.stops[0]?.place.nameEn} → ${ride.stops[ride.stops.length - 1]?.place.nameEn}`, `/admin/rides/${rideId}`, rideId, "DRIVER_ACCEPTED");
      revalidatePath(`/driver/ride/${rideId}`);
      return { ok: "Ride accepted. The passenger has your contact." };
    }
    const why = reason.trim().slice(0, 200) || "No reason given";
    await db.$transaction([
      db.ride.update({ where: { id: rideId }, data: { status: "OPEN", driverId: null, assignedAt: null } }),
      db.assignment.updateMany({ where: { rideId, driverId: user.id, status: "PENDING" }, data: { status: "DECLINED", respondedAt: now, note: why } }),
    ]);
    await notifyAdmins("Chauffeur declined ⚠", `${user.name} declined (${why}). Assign another chauffeur.`, `/admin/bookings/${rideId}`, rideId, "DRIVER_DECLINED");
    return { ok: "Declined. The team will assign someone else." };
  });
}

/** Passenger tells the driver exactly where they are (place + note, optional one-time pin). */
export async function sharePickup(rideId: string, input: { placeId: string | null; note: string; lat?: number | null; lng?: number | null }): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser(["PASSENGER"]);
    const ride = await db.ride.findUnique({ where: { id: rideId } });
    if (!ride || ride.passengerId !== user.id) throw new Error("Ride not found.");
    if (!["OPEN", "ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED"].includes(ride.status)) throw new Error("Pickup can't be changed now.");
    const note = input.note.trim().slice(0, 200);
    if (!input.placeId && !note && input.lat == null) throw new Error("Describe where you are.");
    await db.ride.update({
      where: { id: rideId },
      data: {
        pickupPlaceId: input.placeId ?? ride.pickupPlaceId,
        pickupNote: note || null,
        pickupLat: input.lat ?? null,
        pickupLng: input.lng ?? null,
      },
    });
    if (ride.driverId && ride.status !== "ASSIGNED") {
      const place = input.placeId ? await db.place.findUnique({ where: { id: input.placeId } }) : null;
      await notify({
        userId: ride.driverId,
        rideId,
        type: "PICKUP_SHARED",
        title: "Passenger shared pickup spot",
        body: [place?.nameEn, note].filter(Boolean).join(" · ") || "Location pin shared",
        url: `/driver/ride/${rideId}`,
      });
    }
    return { ok: "Pickup details saved and shared with your chauffeur." };
  });
}

/**
 * Driver reached the passenger and taps "Arrived": the passenger is told (with the plate to look for).
 * No pickup code: the chauffeur starts the trip straight away with startRide.
 */
export async function driverPickup(rideId: string, at?: { lat: number; lng: number; accuracy?: number } | null): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser(["DRIVER"]);
    const ride = await db.ride.findUnique({ where: { id: rideId }, include: { stops: { include: { place: true }, orderBy: { order: "asc" } } } });
    if (!ride || ride.driverId !== user.id) throw new Error("Ride not found.");
    if (ride.status === "DRIVER_ARRIVED") return { ok: "The passenger knows you're here." };
    if (ride.status !== "ACCEPTED") throw new Error("Arrived isn't available now.");
    // "Arrived" only near the pickup: the phone's position, checked here too (never stored)
    if (!at || !Number.isFinite(at.lat) || !Number.isFinite(at.lng)) throw new Error("Turn on location so we can confirm you're at the pickup.");
    const s = await getSettings();
    const pin = ride.pickupLat != null && ride.pickupLng != null ? { lat: ride.pickupLat, lng: ride.pickupLng } : null;
    const target = pin ?? ride.stops[0]?.place;
    const limitM = pin ? s.arriveRadiusM : Math.max(s.arriveRadiusM, 2000);
    const slack = Math.min(150, Math.max(0, at.accuracy ?? 0));
    if (target && haversineKm(at, target) * 1000 > limitM + slack) throw new Error(`Get within ${limitM} m of the pickup to mark "Arrived".`);

    const onTrip = await db.ride.findFirst({ where: { driverId: user.id, status: { in: ["DRIVER_ARRIVED", "STARTED"] }, id: { not: rideId } } });
    if (onTrip) throw new Error("Finish your current ride first.");
    const [, profile] = await db.$transaction([
      db.ride.update({ where: { id: rideId }, data: { status: "DRIVER_ARRIVED", arrivedAt: ride.arrivedAt ?? new Date() } }),
      db.driverProfile.update({ where: { userId: user.id }, data: { availability: "ON_TRIP" }, select: { plateNumber: true } }),
    ]);
    await notify({
      userId: ride.passengerId,
      rideId,
      type: "DRIVER_ARRIVED",
      title: "Your chauffeur has arrived",
      body: profile.plateNumber ? `Look for plate ${profile.plateNumber} at your pickup spot.` : "Your chauffeur is waiting at your pickup spot.",
      url: `/ride/${rideId}`,
    });
    return { ok: "The passenger has been told you've arrived." };
  });
}

/** Where the meter starts: the car, or the pickup when the phone hasn't reported lately. */
async function meterStartPoint(rideId: string, driverId: string, now: Date) {
  const car = await db.driverProfile.findUnique({ where: { userId: driverId }, select: { lat: true, lng: true, locAt: true } });
  if (car?.lat != null && car.lng != null && car.locAt && now.getTime() - car.locAt.getTime() < 2 * 60_000) return { lat: car.lat, lng: car.lng };
  const ride = await db.ride.findUnique({ where: { id: rideId }, select: { pickupLat: true, pickupLng: true, stops: { orderBy: { order: "asc" }, take: 1, select: { place: { select: { lat: true, lng: true } } } } } });
  if (ride?.pickupLat != null && ride.pickupLng != null) return { lat: ride.pickupLat, lng: ride.pickupLng };
  return ride?.stops[0]?.place ?? null;
}

/** Passenger is in the car: the chauffeur starts the trip (no pickup code). */
export async function startRide(rideId: string): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser(["DRIVER"]);
    // only from "Arrived", and only once (a double tap or two devices can't start it twice)
    const now = new Date();
    const at = await meterStartPoint(rideId, user.id, now);
    const res = await db.ride.updateMany({ where: { id: rideId, driverId: user.id, status: "DRIVER_ARRIVED" }, data: { status: "STARTED", startedAt: now, ...(at ? meterStart(at, now) : {}) } });
    if (res.count === 0) {
      const ride = await db.ride.findUnique({ where: { id: rideId }, select: { driverId: true, status: true } });
      if (!ride || ride.driverId !== user.id) throw new Error("Ride not found.");
      if (ride.status === "STARTED") return { ok: "Trip already started." };
      throw new Error("Tap Arrived first.");
    }
    after(() => saveRoadKm(rideId)); // in case the routing servers didn't answer when it was booked
    const ride = await db.ride.findUnique({ where: { id: rideId }, select: { passengerId: true } });
    if (ride) {
      await notify({
        userId: ride.passengerId,
        rideId,
        type: "RIDE_STARTED",
        title: "Your ride has started ✔",
        body: "Enjoy your trip. Use SOS in the app if you ever feel unsafe.",
        url: `/ride/${rideId}`,
      });
    }
    return { ok: "Trip started." };
  });
}

export async function completeRide(rideId: string): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser(["DRIVER"]);
    const ride = await db.ride.findUnique({ where: { id: rideId }, include: { stops: { orderBy: { order: "asc" } } } });
    if (!ride || ride.driverId !== user.id) throw new Error("Ride not found.");
    if (ride.status !== "STARTED") throw new Error("Ride hasn't started.");
    // waiting charge: from the later of pickup time and arrival, after the free minutes, until the trip started
    const s = await getSettings();
    // the rate: city to city uses the intercity waiting rate, otherwise the car type's in-city rate (Fares & traffic)
    const perMin = await waitRatePerMin(ride);
    const waitFrom = Math.max(ride.arrivedAt?.getTime() ?? 0, ride.scheduledAt?.getTime() ?? 0);
    const waitedMin = ride.startedAt && waitFrom ? Math.max(0, Math.floor((ride.startedAt.getTime() - waitFrom) / 60_000)) : 0;
    const chargedMin = Math.max(0, waitedMin - s.waitFreeMin);
    const waitCharge = Math.round(chargedMin * perMin * 100) / 100;
    // extensions the chauffeur accepted during the trip; an unanswered request is dropped
    await db.rideExtension.updateMany({ where: { rideId, status: "PENDING" }, data: { status: "CANCELLED", respondedAt: new Date() } });
    const accepted = await db.rideExtension.findMany({ where: { rideId, status: "ACCEPTED" }, include: { place: { select: { nameEn: true } } }, orderBy: { createdAt: "asc" } });
    const extensions = accepted.map((e) => ({ label: extensionLabel(e), amount: e.amount }));
    const extTotal = Math.round(extensions.reduce((a, e) => a + e.amount, 0) * 100) / 100;
    // overtime: past the booked time (+ extensions) and the free minutes, until the passenger's "Trip finished" or now
    const completedAt = new Date();
    const ot = await overtimeOf(ride, completedAt);
    const otCharge = ot?.charge ?? 0;
    // the kilometres driven at the booking's rates; hourly and older bookings: the agreed price, plus the metres past the drop-off
    const car = await db.driverProfile.findUnique({ where: { userId: user.id }, select: { lat: true, lng: true, locAt: true } });
    const metered = meterOfRide(ride, meterSawEnd(ride, car, ride.passengerDoneAt ?? completedAt));
    const tripFare = metered ? metered.tripFare : ride.finalFare ?? ride.offeredFare;
    const extra = metered ? metered.extra : extraOfRide(ride, accepted);
    const total = Math.round((tripFare + waitCharge + extTotal + otCharge + (extra?.charge ?? 0)) * 100) / 100;
    const cfg = await getFareConfig(ride.cityId);
    const split = splitFare(total, cfg.vatOn, cfg.commissionPct);
    const overtime = ot ? { overMin: ot.overMin, graceMin: ot.graceMin, chargedMin: ot.chargedMin, perMin: ot.perMin, charge: otCharge, bookedEndAt: ot.bookedEndAt, stoppedByPassenger: Boolean(ot.stoppedAt) } : null;
    const breakdown = { ...JSON.parse(ride.fareBreakdown || "{}"), waiting: { waitedMin, freeMin: s.waitFreeMin, chargedMin, perMin, charge: waitCharge }, tripFare, extensions, extTotal, overtime, extra, driven: metered, agreed: ride.finalFare ?? ride.offeredFare };
    const extras = extrasText(waitCharge, extTotal, otCharge, extra);
    const earning = total - split.vat - split.commission;
    await db.$transaction([
      db.ride.update({ where: { id: rideId }, data: { status: "COMPLETED", completedAt, finalFare: total, vat: split.vat, commission: split.commission, fareBreakdown: JSON.stringify(breakdown), extraLat: null, extraLng: null, meterLat: null, meterLng: null } }),
      db.driverProfile.update({ where: { userId: user.id }, data: { availability: "ONLINE", lastSeenAt: new Date(), earningsTotal: { increment: earning } } }),
    ]);
    after(async () => {
      await saveRoad(rideId, "driven", true);
      if (extra) await saveRoad(rideId, "extra", true);
    });
    await notify({
      userId: ride.passengerId,
      rideId,
      type: "RIDE_COMPLETED",
      title: "You've arrived 🎉 Please rate your ride",
      body: `Ride completed${metered ? ` · ${metered.km} km` : ""} · ${sar(total)} (cash)${extras ? ` incl. ${extras}` : ""}. Your receipt is on the ride page. Rate your chauffeur to book your next ride.`,
      url: `/ride/${rideId}`,
    });
    return { ok: extras ? `Trip ended · collect ${sar(total)} (incl. ${extras}).` : `Trip ended · collect ${sar(total)}.` };
  });
}

function extrasText(waiting: number, extensions: number, overtime: number, extra: { meters: number; charge: number } | null) {
  return [waiting ? `${sar(waiting)} waiting` : "", extensions ? `${sar(extensions)} extensions` : "", overtime ? `${sar(overtime)} overtime` : "", extra ? `${sar(extra.charge)} for ${metresText(extra.meters)} past the drop-off` : ""].filter(Boolean).join(", ");
}

/**
 * Passenger confirms the trip is finished (asked when the booked time is up). Overtime and extra distance stop counting from now;
 * the chauffeur is told to end the trip and collect the fare.
 */
export async function passengerFinished(rideId: string): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser(["PASSENGER"]);
    const ride = await db.ride.findUnique({ where: { id: rideId } });
    if (!ride || ride.passengerId !== user.id) throw new Error("Ride not found.");
    if (ride.status !== "STARTED") throw new Error("This trip isn't in progress.");
    if (ride.passengerDoneAt) return { ok: "Already confirmed. Nothing more is added." };
    await db.ride.update({ where: { id: rideId }, data: { passengerDoneAt: new Date() } });
    await db.rideExtension.updateMany({ where: { rideId, status: "PENDING" }, data: { status: "CANCELLED", respondedAt: new Date() } });
    if (ride.driverId) {
      await notify({ userId: ride.driverId, rideId, type: "PASSENGER_DONE", title: "Passenger confirmed the trip is finished", body: "Tap End trip and collect the fare. Nothing more is added.", url: `/driver/ride/${rideId}` });
    }
    return { ok: "Thanks! Your chauffeur will end the trip. Nothing more is added." };
  });
}

/* ---------- Extend the trip: the passenger asks during the trip, the chauffeur accepts ---------- */

const extensionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("HOURS"), hours: z.number().int().min(1).max(24) }),
  z.object({ kind: z.literal("STOP"), placeId: z.string().min(1) }),
  z.object({ kind: z.literal("WAIT"), minutes: z.number().int().min(1).max(240) }),
]);

async function passengerTrip(rideId: string) {
  const user = await authUser(["PASSENGER"]);
  const ride = await db.ride.findUnique({ where: { id: rideId } });
  if (!ride || ride.passengerId !== user.id) throw new Error("Ride not found.");
  if (ride.status !== "STARTED") throw new Error("You can extend the trip once it has started.");
  if (ride.passengerDoneAt) throw new Error("You've confirmed the trip is finished.");
  return ride;
}

/** Price preview before the passenger sends the request. */
export async function quoteExtension(rideId: string, input: ExtensionInput): Promise<ActionState & { amount?: number; minutes?: number; km?: number }> {
  try {
    const ride = await passengerTrip(rideId);
    const price = await priceExtension(ride, extensionSchema.parse(input));
    return { amount: price.amount, minutes: price.minutes, km: price.km };
  } catch (e) {
    return { error: e instanceof z.ZodError ? "Check the details and try again." : e instanceof Error ? e.message : "Something went wrong." };
  }
}

export async function requestExtension(rideId: string, input: ExtensionInput): Promise<ActionState> {
  return safe(async () => {
    const ride = await passengerTrip(rideId);
    if (!ride.driverId) throw new Error("No chauffeur on this trip.");
    if (await db.rideExtension.findFirst({ where: { rideId, status: "PENDING" }, select: { id: true } })) throw new Error("Your chauffeur hasn't answered your last request yet.");
    const data = extensionSchema.parse(input);
    const price = await priceExtension(ride, data);
    const ext = await db.rideExtension.create({
      data: { rideId, kind: data.kind, hours: price.hours, minutes: price.minutes, km: price.km, placeId: price.placeId, amount: price.amount },
      include: { place: { select: { nameEn: true } } },
    });
    await notify({
      userId: ride.driverId,
      rideId,
      type: "EXTENSION_REQUEST",
      title: `Passenger wants to extend: ${extensionLabel(ext)}`,
      body: `${sar(price.amount)} extra${price.metered ? " plus the kilometres" : ""}. Accept or decline on the trip screen.`,
      url: `/driver/ride/${rideId}`,
    });
    return { ok: "Request sent. Waiting for your chauffeur to accept." };
  });
}

/** The passenger takes back a request the chauffeur hasn't answered. */
export async function cancelExtension(rideId: string): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser(["PASSENGER"]);
    const ride = await db.ride.findUnique({ where: { id: rideId }, select: { passengerId: true } });
    if (!ride || ride.passengerId !== user.id) throw new Error("Ride not found.");
    const res = await db.rideExtension.updateMany({ where: { rideId, status: "PENDING" }, data: { status: "CANCELLED", respondedAt: new Date() } });
    if (!res.count) throw new Error("Nothing to cancel: your chauffeur already answered.");
    return { ok: "Request cancelled." };
  });
}

/** Chauffeur accepts or declines. Accepting adds the time / stop to the trip; the amount is added when the trip ends. */
export async function respondExtension(extensionId: string, accept: boolean): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser(["DRIVER"]);
    const ext = await db.rideExtension.findUnique({ where: { id: extensionId }, include: { ride: true, place: { select: { nameEn: true } } } });
    if (!ext || ext.ride.driverId !== user.id) throw new Error("Request not found.");
    if (ext.status !== "PENDING") throw new Error("This request was already answered or cancelled.");
    const ride = ext.ride;
    const label = extensionLabel(ext);
    const respondedAt = new Date();

    if (!accept) {
      await db.rideExtension.update({ where: { id: ext.id }, data: { status: "DECLINED", respondedAt } });
      await notify({ userId: ride.passengerId, rideId: ride.id, type: "EXTENSION_DECLINED", title: "Chauffeur can't extend the trip", body: `${label} was declined. Your trip and fare stay the same.`, url: `/ride/${ride.id}` });
      return { ok: "Declined. The passenger has been told." };
    }

    if (ride.status !== "STARTED") throw new Error("The trip isn't in progress any more.");
    // more time on the road must not run into the chauffeur's next booking
    if (ext.minutes && ride.scheduledAt) {
      const clash = await clashingRide(user.id, ride.scheduledAt, ride.minutes + ext.minutes, ride.id);
      if (clash && clash.status !== "STARTED" && clash.status !== "DRIVER_ARRIVED") {
        throw new Error(`You have another booking at ${fmtDateTime(clash.scheduledAt)}. Decline, or ask the team to move it.`);
      }
    }

    if (ext.kind === "STOP" && ext.placeId) {
      const last = await db.rideStop.findFirst({ where: { rideId: ride.id }, orderBy: { order: "desc" } });
      if (!last) throw new Error("This trip has no drop-off.");
      await db.$transaction([
        db.rideStop.update({ where: { id: last.id }, data: { order: last.order + 1 } }),
        db.rideStop.create({ data: { rideId: ride.id, order: last.order, placeId: ext.placeId, type: "STOP" } }),
        db.ride.update({ where: { id: ride.id }, data: { km: { increment: ext.km }, minutes: { increment: ext.minutes }, roadKm: null, ...NO_EXTRA, ...NO_EXTRA_PATH } }),
        db.rideExtension.update({ where: { id: ext.id }, data: { status: "ACCEPTED", respondedAt } }),
      ]);
      after(() => saveRoadKm(ride.id));
    } else {
      await db.$transaction([
        db.ride.update({
          where: { id: ride.id },
          data: { minutes: { increment: ext.minutes }, ...(ext.kind === "WAIT" ? { breakMinutes: { increment: ext.minutes } } : {}) },
        }),
        db.rideExtension.update({ where: { id: ext.id }, data: { status: "ACCEPTED", respondedAt } }),
      ]);
    }
    await notify({ userId: ride.passengerId, rideId: ride.id, type: "EXTENSION_ACCEPTED", title: `Trip extended: ${label}`, body: `${sar(ext.amount)} is added to your fare (cash at the end).`, url: `/ride/${ride.id}` });
    return { ok: `Accepted · ${sar(ext.amount)} added to the fare.` };
  });
}

export async function cancelRide(rideId: string, reason: string): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser(["PASSENGER", "DRIVER"]);
    const ride = await db.ride.findUnique({ where: { id: rideId } });
    if (!ride) throw new Error("Ride not found.");
    const isPassenger = ride.passengerId === user.id;
    const isDriver = ride.driverId === user.id;
    if (!isPassenger && !isDriver) throw new Error("Not your ride.");
    const why = reason.trim().slice(0, 200) || "No reason given";
    const now = new Date();

    const active = ["OPEN", "ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"];
    if (!active.includes(ride.status)) throw new Error("This ride is already finished or cancelled.");
    // a chauffeur on this trip becomes free again
    const freeDriver = (id: string | null) => (id ? [db.driverProfile.updateMany({ where: { userId: id, availability: "ON_TRIP" }, data: { availability: "ONLINE" } })] : []);

    if (isDriver) {
      if (ride.status === "STARTED") {
        // passenger is already in the car: the trip ends here, it can't go to another chauffeur
        await db.$transaction([
          db.ride.update({ where: { id: rideId }, data: { status: "CANCELLED", cancelReason: why, cancelledBy: "DRIVER", cancelledAt: now } }),
          db.assignment.updateMany({ where: { rideId, status: { in: ["PENDING", "ACCEPTED"] } }, data: { status: "CANCELLED", respondedAt: now, note: `Chauffeur cancelled: ${why}` } }),
          ...freeDriver(user.id),
        ]);
        await notify({ userId: ride.passengerId, rideId, type: "DRIVER_CANCELLED", title: "Your chauffeur cancelled the trip", body: `Reason: ${why}. Contact support if you need help.`, url: `/ride/${rideId}` });
        await notifyAdmins("Chauffeur cancelled a trip in progress ⚠", `${user.name}: ${why}`, `/admin/rides/${rideId}`, rideId, "DRIVER_CANCELLED");
        return { ok: "Trip cancelled. The passenger and the team are told." };
      }
      // before the trip starts: the booking goes back to the queue so another chauffeur can take it
      await db.$transaction([
        db.ride.update({ where: { id: rideId }, data: { status: "OPEN", driverId: null, assignedAt: null, acceptedAt: null, arrivedAt: null, finalFare: null, code: null, codeAttempts: 0 } }),
        db.assignment.updateMany({ where: { rideId, driverId: user.id, status: { in: ["PENDING", "ACCEPTED"] } }, data: { status: "CANCELLED", respondedAt: now, note: `Chauffeur cancelled: ${why}` } }),
        db.driverProfile.update({ where: { userId: user.id }, data: { availability: "ONLINE" } }),
      ]);
      await notify({ userId: ride.passengerId, rideId, type: "DRIVER_CANCELLED", title: "Your chauffeur can't make it", body: "Don't worry, our team is assigning another chauffeur now.", url: `/ride/${rideId}` });
      await notifyAdmins("Chauffeur cancelled a ride ⚠", `${user.name} cancelled (${why}). Assign another chauffeur urgently.`, `/admin/bookings/${rideId}`, rideId, "DRIVER_RELEASED");
      return { ok: "Ride cancelled. The team will give it to another chauffeur." };
    }

    // Passengers can cancel at any time, even after a chauffeur is assigned or the trip has started.
    await db.$transaction([
      db.ride.update({ where: { id: rideId }, data: { status: "CANCELLED", cancelReason: why, cancelledBy: "PASSENGER", cancelledAt: now } }),
      db.assignment.updateMany({ where: { rideId, status: { in: ["PENDING", "ACCEPTED"] } }, data: { status: "CANCELLED", respondedAt: now, note: "Passenger cancelled" } }),
      ...freeDriver(ride.driverId),
    ]);
    if (ride.driverId) {
      await notify({ userId: ride.driverId, rideId, type: "PASSENGER_CANCELLED", title: "Passenger cancelled the ride", body: `Reason: ${why}`, url: "/driver" });
    }
    await notifyAdmins("Booking cancelled by passenger", `${user.name}${ride.driverId ? " (chauffeur was assigned)" : ""}: ${why}`, `/admin/rides/${rideId}`, rideId, "PASSENGER_CANCELLED");
    return { ok: "Ride cancelled." };
  });
}

export async function rateRide(rideId: string, stars: number, comment: string): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser(["PASSENGER", "DRIVER"]);
    const ride = await db.ride.findUnique({ where: { id: rideId } });
    if (!ride || ride.status !== "COMPLETED" || !ride.driverId) throw new Error("You can rate after the ride is completed.");
    const toUserId = user.id === ride.passengerId ? ride.driverId : user.id === ride.driverId ? ride.passengerId : null;
    if (!toUserId) throw new Error("Not your ride.");
    const n = Math.round(stars);
    if (n < 1 || n > 5) throw new Error("Choose 1 to 5 stars.");
    await db.rating.create({ data: { rideId, fromUserId: user.id, toUserId, stars: n, comment: comment.trim().slice(0, 300) || null } });
    const agg = await db.rating.aggregate({ where: { toUserId }, _avg: { stars: true }, _count: true });
    await db.user.update({ where: { id: toUserId }, data: { avgRating: Math.round((agg._avg.stars ?? 0) * 100) / 100, ratingCount: agg._count } });
    if (n <= 2) await notifyAdmins(`Low rating: ${n}★`, `${user.name} rated a ride ${n}★${comment ? `: “${comment.slice(0, 80)}”` : ""}`, `/admin/rides/${rideId}`, rideId, "LOW_RATING");
    revalidatePath("/ride");
    return { ok: "Thanks for your rating!" };
  });
}

export async function reportIssue(rideId: string | null, category: string, text: string): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser(["PASSENGER", "DRIVER"]);
    if (text.trim().length < 5) throw new Error("Tell us a bit more.");
    let againstUserId: string | null = null;
    if (rideId) {
      const ride = await db.ride.findUnique({ where: { id: rideId } });
      if (!ride || (ride.passengerId !== user.id && ride.driverId !== user.id)) throw new Error("Ride not found.");
      againstUserId = user.id === ride.passengerId ? ride.driverId : ride.passengerId;
    }
    await db.report.create({ data: { rideId, reporterId: user.id, againstUserId, category, text: text.trim().slice(0, 1000) } });
    await notifyAdmins(`New report: ${category}`, `From ${user.name}`, "/admin/reports", undefined, "NEW_REPORT");
    return { ok: "Report sent. Our team will review it." };
  });
}

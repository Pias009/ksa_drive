"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { authUser } from "@/lib/auth";
import { categoryAvailability, notifyAdmins } from "@/lib/dispatch";
import { splitFare } from "@/lib/fare";
import { notify } from "@/lib/notify";
import { quoteTrip } from "@/lib/quote";
import { allInRiyadh } from "@/lib/riyadh";
import { unratedRide } from "@/lib/ride-rules";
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

    const q = await quoteTrip({ placeIds: d.placeIds, breaks: d.breaks, categoryId: d.categoryId, at: scheduledAt, pickupPoint: d.pickupPoint ?? null, hours: isHourly ? d.hours : null });
    const fare = Math.round(d.offeredFare);
    if (fare < q.min || fare > q.max) throw new Error(`Your fare must be between ${sar(q.min)} and ${sar(q.max)}.`);
    // only car types with a free chauffeur at that time can be booked
    if (d.categoryId) {
      const free = (await categoryAvailability(q.cityId, scheduledAt, q.minutes))[d.categoryId]?.free ?? 0;
      if (free === 0) throw new Error("All cars of that type are busy at that time. Choose another car type or time.");
    }
    const last = d.placeIds.length - 1;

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
        pickupNote: d.pickupPoint ? "Exact spot pinned on map" : null,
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
    await db.place.updateMany({ where: { id: { in: d.placeIds } }, data: { usageCount: { increment: 1 } } });
    const leadText = Math.round(leadMin) < 60 ? `in ${Math.round(leadMin)} min` : fmtDateTime(scheduledAt);
    await notifyAdmins(
      `New booking · pickup ${leadText}`,
      `${isHourly ? `Hourly ${d.hours} h from ${ride.stops[0].place.nameEn}` : `${ride.stops[0].place.nameEn} → ${ride.stops[last].place.nameEn}`} · ${sar(fare)} · ${user.name}.${d.arrival ? ` Arriving by ${d.arrival.mode.toLowerCase()} ${d.arrival.ref}.` : ""} Assign a chauffeur.`,
      `/admin/bookings/${ride.id}`,
      ride.id,
      "NEW_BOOKING",
    );
    return { ok: "Booking received.", data: { rideId: ride.id } };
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

function newCode() {
  return String(randomInt(0, 10000)).padStart(4, "0");
}

/** Driver reached the passenger and taps "Pickup": a verification code is sent to the passenger. */
export async function driverPickup(rideId: string): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser(["DRIVER"]);
    const ride = await db.ride.findUnique({ where: { id: rideId } });
    if (!ride || ride.driverId !== user.id) throw new Error("Ride not found.");
    if (ride.status !== "ACCEPTED" && ride.status !== "DRIVER_ARRIVED") throw new Error("Pickup isn't available now.");
    const onTrip = await db.ride.findFirst({ where: { driverId: user.id, status: { in: ["DRIVER_ARRIVED", "STARTED"] }, id: { not: rideId } } });
    if (onTrip) throw new Error("Finish your current ride first.");
    const code = newCode();
    await db.$transaction([
      db.ride.update({ where: { id: rideId }, data: { status: "DRIVER_ARRIVED", arrivedAt: ride.arrivedAt ?? new Date(), code, codeAttempts: 0, codeSentAt: new Date() } }),
      db.driverProfile.update({ where: { userId: user.id }, data: { availability: "ON_TRIP" } }),
    ]);
    await notify({
      userId: ride.passengerId,
      rideId,
      type: "PICKUP_CODE",
      title: `Your chauffeur is here · code ${code}`,
      body: `Tell your chauffeur this code to confirm it's you: ${code}`,
      url: `/ride/${rideId}`,
    });
    return { ok: ride.status === "DRIVER_ARRIVED" ? "New code sent to the passenger." : "Code sent. Ask the passenger for it." };
  });
}

export async function verifyCode(rideId: string, code: string): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser(["DRIVER"]);
    const ride = await db.ride.findUnique({ where: { id: rideId } });
    if (!ride || ride.driverId !== user.id) throw new Error("Ride not found.");
    if (ride.status !== "DRIVER_ARRIVED" || !ride.code) throw new Error("Tap Pickup first to send the code.");
    const s = await getSettings();
    if (ride.codeAttempts >= s.codeMaxAttempts) throw new Error("Too many wrong codes. Tap “Resend code”.");
    if (code.trim() !== ride.code) {
      const attempts = ride.codeAttempts + 1;
      await db.ride.update({ where: { id: rideId }, data: { codeAttempts: attempts } });
      if (attempts >= s.codeMaxAttempts) {
        await notify({ userId: ride.passengerId, rideId, type: "CODE_ALERT", title: "Several wrong pickup codes", body: "Your chauffeur entered a wrong code several times. Only share your code with your confirmed chauffeur.", url: `/ride/${rideId}` });
      }
      throw new Error(`Wrong code. ${Math.max(0, s.codeMaxAttempts - attempts)} tries left.`);
    }
    await db.ride.update({ where: { id: rideId }, data: { status: "STARTED", startedAt: new Date(), code: null } });
    await notify({
      userId: ride.passengerId,
      rideId,
      type: "RIDE_STARTED",
      title: "Chauffeur confirmed you: ride started ✔",
      body: "Enjoy your trip. Use SOS in the app if you ever feel unsafe.",
      url: `/ride/${rideId}`,
    });
    return { ok: "Passenger verified. Ride started." };
  });
}

export async function completeRide(rideId: string): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser(["DRIVER"]);
    const ride = await db.ride.findUnique({ where: { id: rideId } });
    if (!ride || ride.driverId !== user.id) throw new Error("Ride not found.");
    if (ride.status !== "STARTED") throw new Error("Ride hasn't started.");
    const earning = (ride.finalFare ?? 0) - ride.vat - ride.commission;
    await db.$transaction([
      db.ride.update({ where: { id: rideId }, data: { status: "COMPLETED", completedAt: new Date() } }),
      db.driverProfile.update({ where: { userId: user.id }, data: { availability: "ONLINE", lastSeenAt: new Date(), earningsTotal: { increment: earning } } }),
    ]);
    await notify({
      userId: ride.passengerId,
      rideId,
      type: "RIDE_COMPLETED",
      title: "You've arrived 🎉 Please rate your ride",
      body: `Ride completed · ${sar(ride.finalFare)} (cash). Rate your chauffeur to book your next ride.`,
      url: `/ride/${rideId}`,
    });
    return { ok: "Ride completed." };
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

    if (isDriver) {
      // Driver backs out after accepting: the booking goes back to the admin queue.
      if (!["ACCEPTED", "DRIVER_ARRIVED"].includes(ride.status)) throw new Error("This ride can't be released now.");
      await db.$transaction([
        db.ride.update({ where: { id: rideId }, data: { status: "OPEN", driverId: null, assignedAt: null, acceptedAt: null, arrivedAt: null, finalFare: null, code: null, codeAttempts: 0 } }),
        db.assignment.updateMany({ where: { rideId, driverId: user.id, status: "ACCEPTED" }, data: { status: "CANCELLED", note: `Chauffeur released: ${why}` } }),
        db.driverProfile.update({ where: { userId: user.id }, data: { availability: "ONLINE" } }),
      ]);
      await notify({ userId: ride.passengerId, rideId, type: "DRIVER_CANCELLED", title: "Your chauffeur can't make it", body: "Don't worry, our team is assigning another chauffeur now.", url: `/ride/${rideId}` });
      await notifyAdmins("Chauffeur released a ride ⚠", `${user.name} released the ride (${why}). Assign another chauffeur urgently.`, `/admin/bookings/${rideId}`, rideId, "DRIVER_RELEASED");
      return { ok: "Ride released. The team will reassign it." };
    }

    // Passengers can cancel only before a driver is assigned.
    if (ride.status !== "OPEN") throw new Error("A chauffeur is already assigned, so this trip can't be cancelled. Please contact support.");
    await db.ride.update({ where: { id: rideId }, data: { status: "CANCELLED", cancelReason: why, cancelledBy: "PASSENGER", cancelledAt: now } });
    await db.assignment.updateMany({ where: { rideId, status: { in: ["PENDING", "ACCEPTED"] } }, data: { status: "CANCELLED", respondedAt: now, note: "Passenger cancelled" } });
    if (ride.driverId) {
      await notify({ userId: ride.driverId, rideId, type: "PASSENGER_CANCELLED", title: "Passenger cancelled the ride", body: `Reason: ${why}`, url: "/driver" });
    }
    await notifyAdmins("Booking cancelled by passenger", `${user.name}: ${why}`, `/admin/rides/${rideId}`, rideId, "PASSENGER_CANCELLED");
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

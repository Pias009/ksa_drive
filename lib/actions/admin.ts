"use server";

import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { authUser } from "@/lib/auth";
import { normalizePlaceName } from "@/lib/geo";
import { audit, notify, notifyMany } from "@/lib/notify";
import { rankDriversForRide } from "@/lib/dispatch";
import { DEFAULT_SETTINGS, getFareConfig, getSettings, saveSettings } from "@/lib/settings";
import { splitFare } from "@/lib/fare";
import { fmtDateTime, normalizeSaudiPhone, sar } from "@/lib/utils";
import { deleteUpload } from "@/lib/uploads";
import { safe, type ActionState } from "@/lib/action-state";

const admin = () => authUser(["ADMIN", "SUPER_ADMIN"]);
const superAdmin = () => authUser(["SUPER_ADMIN"]);
const num = (fd: FormData, k: string) => {
  const v = Number(fd.get(k));
  if (!Number.isFinite(v)) throw new Error(`Invalid number for ${k}.`);
  return v;
};

// ---------- Driver verification ----------

export async function approveDriver(profileId: string): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const p = await db.driverProfile.update({
      where: { id: profileId },
      data: { verification: "APPROVED", verifiedAt: new Date(), rejectReason: null },
      include: { user: true },
    });
    await db.driverDocument.updateMany({ where: { driverId: profileId, status: "PENDING" }, data: { status: "APPROVED" } });
    await notify({ userId: p.userId, type: "DRIVER_APPROVED", title: "You're approved! 🎉", body: "Your documents are verified. Go active to start receiving ride requests.", url: "/driver" });
    await audit(me.id, "APPROVE_DRIVER", "driver", profileId, p.user.name);
    revalidatePath("/admin", "layout");
    return { ok: `${p.user.name} approved.` };
  });
}

export async function rejectDriver(profileId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const reason = String(fd.get("reason") ?? "").trim();
    if (reason.length < 5) throw new Error("Write a reason the chauffeur can act on.");
    const p = await db.driverProfile.update({
      where: { id: profileId },
      data: { verification: "REJECTED", rejectReason: reason, availability: "OFFLINE" },
      include: { user: true },
    });
    await notify({ userId: p.userId, type: "DRIVER_REJECTED", title: "Changes needed on your documents", body: reason, url: "/driver/pending" });
    await audit(me.id, "REJECT_DRIVER", "driver", profileId, reason);
    revalidatePath("/admin", "layout");
    return { ok: "Chauffeur notified." };
  });
}

export async function setDocStatus(docId: string, status: "APPROVED" | "REJECTED" | "PENDING", note?: string) {
  const me = await admin();
  const doc = await db.driverDocument.update({ where: { id: docId }, data: { status, note: status === "REJECTED" ? note || "Please upload a clearer photo." : null } });
  await audit(me.id, `DOC_${status}`, "document", docId, doc.type);
  revalidatePath(`/admin/verification/${doc.driverId}`);
}

export async function forceOffline(profileId: string) {
  const me = await admin();
  await db.driverProfile.updateMany({ where: { id: profileId, availability: "ONLINE" }, data: { availability: "OFFLINE" } });
  await audit(me.id, "FORCE_OFFLINE", "driver", profileId);
  revalidatePath("/admin/active-drivers");
}

// ---------- Users ----------

export async function setUserStatus(userId: string, status: "ACTIVE" | "SUSPENDED" | "BANNED") {
  const me = await admin();
  const target = await db.user.findUnique({ where: { id: userId } });
  if (!target) throw new Error("User not found");
  if (target.role === "SUPER_ADMIN" || (target.role === "ADMIN" && me.role !== "SUPER_ADMIN")) throw new Error("Not allowed");
  await db.user.update({ where: { id: userId }, data: { status } });
  if (status !== "ACTIVE") await db.driverProfile.updateMany({ where: { userId }, data: { availability: "OFFLINE" } });
  await audit(me.id, `USER_${status}`, "user", userId, target.name);
  revalidatePath(`/admin/users/${userId}`);
  revalidatePath("/admin/users");
}

export async function resetPassword(userId: string): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const temp = randomBytes(4).toString("hex");
    const u = await db.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(temp, 10) } });
    await audit(me.id, "RESET_PASSWORD", "user", userId, u.name);
    return { ok: `Temporary password for ${u.name}: ${temp}. Share it securely and ask them to change it.` };
  });
}

/**
 * Permanently delete a chauffeur account: login, profile, car, documents (and their files), routes,
 * ratings, notifications. Past rides stay for the passengers' history with the chauffeur unlinked.
 * Refused while the chauffeur has a trip in progress: unassign or cancel it first.
 */
export async function deleteDriverAccount(userId: string): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const u = await db.user.findUnique({ where: { id: userId }, include: { driver: { include: { documents: true } } } });
    if (!u) throw new Error("User not found.");
    if (u.role !== "DRIVER") throw new Error("Only chauffeur accounts can be deleted here.");

    const active = await db.ride.count({ where: { driverId: userId, status: { in: ["ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"] } } });
    if (active) throw new Error(`This chauffeur has ${active} active trip${active > 1 ? "s" : ""}. Unassign or cancel ${active > 1 ? "them" : "it"} first.`);

    // Passengers this chauffeur rated: their averages are recomputed after the ratings go.
    const rated = await db.rating.findMany({ where: { fromUserId: userId }, select: { toUserId: true } });
    const profileId = u.driver?.id;

    await db.$transaction([
      db.assignment.deleteMany({ where: { driverId: userId } }),
      db.rating.deleteMany({ where: { OR: [{ fromUserId: userId }, { toUserId: userId }] } }),
      db.report.deleteMany({ where: { reporterId: userId } }),
      db.report.updateMany({ where: { againstUserId: userId }, data: { againstUserId: null } }),
      db.ride.updateMany({ where: { driverId: userId }, data: { driverId: null } }),
      db.place.updateMany({ where: { createdById: userId }, data: { createdById: null } }),
      db.savedPlace.deleteMany({ where: { userId } }),
      db.notification.deleteMany({ where: { userId } }),
      ...(profileId
        ? [
            db.driverRoutePoint.deleteMany({ where: { route: { driverId: profileId } } }),
            db.driverRoute.deleteMany({ where: { driverId: profileId } }),
            db.driverDocument.deleteMany({ where: { driverId: profileId } }),
            db.driverProfile.delete({ where: { id: profileId } }),
          ]
        : []),
      db.user.delete({ where: { id: userId } }),
    ]);

    for (const toUserId of new Set(rated.map((r) => r.toUserId))) {
      const agg = await db.rating.aggregate({ where: { toUserId }, _avg: { stars: true }, _count: true });
      await db.user.update({ where: { id: toUserId }, data: { avgRating: Math.round((agg._avg.stars ?? 0) * 100) / 100, ratingCount: agg._count } });
    }

    const files = [...(u.driver?.documents.map((d) => d.file) ?? []), u.photo?.startsWith("/api/files/") ? u.photo.slice("/api/files/".length) : null];
    await Promise.all(files.map((f) => deleteUpload(f)));

    await audit(me.id, "DELETE_DRIVER", "user", userId, [u.name, u.email, u.phone].filter(Boolean).join(" · "));
    revalidatePath("/admin", "layout");
    redirect("/admin/users");
  });
}

// ---------- Rides ----------

export async function adminCancelRide(rideId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const reason = String(fd.get("reason") ?? "").trim() || "Cancelled by support";
    const ride = await db.ride.findUnique({ where: { id: rideId } });
    if (!ride) throw new Error("Ride not found.");
    if (!["OPEN", "ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"].includes(ride.status)) throw new Error("Ride is already closed.");
    const now = new Date();
    await db.ride.update({ where: { id: rideId }, data: { status: "CANCELLED", cancelReason: reason, cancelledBy: "ADMIN", cancelledAt: now } });
    await db.assignment.updateMany({ where: { rideId, status: { in: ["PENDING", "ACCEPTED"] } }, data: { status: "CANCELLED", respondedAt: now, note: "Cancelled by admin" } });
    if (ride.driverId) {
      await db.driverProfile.updateMany({ where: { userId: ride.driverId, availability: "ON_TRIP" }, data: { availability: "ONLINE" } });
    }
    const msg = { rideId, type: "ADMIN_CANCELLED", title: "Ride cancelled by goti support", body: reason };
    await notifyMany([{ ...msg, userId: ride.passengerId, url: `/ride/${rideId}` }, ...(ride.driverId ? [{ ...msg, userId: ride.driverId, url: "/driver" }] : [])]);
    await audit(me.id, "CANCEL_RIDE", "ride", rideId, reason);
    revalidatePath(`/admin/rides/${rideId}`);
    revalidatePath("/admin/bookings");
    return { ok: "Ride cancelled and both sides notified." };
  });
}

// ---------- Assigning drivers to bookings ----------

/** Admin assigns (or re-assigns) a driver. The driver must accept within the configured time. */
export async function assignDriver(rideId: string, driverUserId: string, note?: string): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const ride = await db.ride.findUnique({ where: { id: rideId }, include: { stops: { include: { place: true }, orderBy: { order: "asc" } } } });
    if (!ride) throw new Error("Booking not found.");
    if (!["OPEN", "ASSIGNED", "ACCEPTED"].includes(ride.status)) throw new Error("This booking can't be assigned now.");
    if (ride.driverId === driverUserId && ride.status !== "OPEN") throw new Error("This chauffeur is already assigned.");
    const ranked = await rankDriversForRide(rideId);
    const pick = ranked.find((d) => d.userId === driverUserId);
    if (!pick) throw new Error("Chauffeur not found in this city.");
    if (pick.ineligible) throw new Error(`Can't assign: ${pick.ineligible}.`);

    const now = new Date();
    const previous = ride.driverId;
    await db.$transaction([
      db.assignment.updateMany({ where: { rideId, status: { in: ["PENDING", "ACCEPTED"] } }, data: { status: "CANCELLED", respondedAt: now, note: "Re-assigned by admin" } }),
      db.assignment.create({ data: { rideId, driverId: driverUserId, adminId: me.id, matchType: pick.matchType, distanceKm: pick.distanceKm, note: note || null } }),
      db.ride.update({ where: { id: rideId }, data: { status: "ASSIGNED", driverId: driverUserId, assignedAt: now, acceptedAt: null, finalFare: null } }),
    ]);
    const s = await getSettings();
    const from = ride.stops[0]?.place.nameEn;
    const to = ride.stops[ride.stops.length - 1]?.place.nameEn;
    await notify({
      userId: driverUserId,
      rideId,
      type: "NEW_ASSIGNMENT",
      title: `New ride assigned · ${sar(ride.offeredFare)}`,
      body: `${from} → ${to} · pickup ${fmtDateTime(ride.scheduledAt)}. Accept within ${s.driverAcceptMin} min.`,
      url: `/driver/ride/${rideId}`,
    });
    if (previous && previous !== driverUserId) {
      await notify({ userId: previous, rideId, type: "ASSIGNMENT_REMOVED", title: "Ride re-assigned", body: `${from} → ${to} was given to another chauffeur by the team.`, url: "/driver" });
    }
    await notify({ userId: ride.passengerId, rideId, type: "DRIVER_ASSIGNED", title: "Chauffeur assigned", body: `${pick.name} has been assigned. Waiting for their confirmation.`, url: `/ride/${rideId}` });
    await audit(me.id, previous ? "REASSIGN_DRIVER" : "ASSIGN_DRIVER", "ride", rideId, `${pick.name} (★ ${pick.rating.toFixed(1)}, ${pick.availability})`);
    revalidatePath("/admin/bookings");
    revalidatePath(`/admin/bookings/${rideId}`);
    return { ok: `Assigned to ${pick.name}. Waiting for the chauffeur to accept.` };
  });
}

/**
 * Admin sets the trip price (any amount, not limited to the passenger's range).
 * Once a chauffeur has accepted, VAT/commission follow the new price; on a completed trip the
 * chauffeur's earnings are corrected by the difference. Passenger and chauffeur are notified.
 */
export async function setRideFare(rideId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const fare = Math.round(num(fd, "fare"));
    const reason = String(fd.get("reason") ?? "").trim().slice(0, 200);
    if (fare < 1 || fare > 100_000) throw new Error("Enter a price between 1 and 100,000 SAR.");
    const ride = await db.ride.findUnique({ where: { id: rideId }, include: { stops: { include: { place: true }, orderBy: { order: "asc" } } } });
    if (!ride) throw new Error("Trip not found.");
    if (ride.status === "CANCELLED" || ride.status === "EXPIRED") throw new Error("This trip is closed, so its price can't change.");
    const old = ride.finalFare ?? ride.offeredFare;
    if (fare === old) return { ok: "Price unchanged." };

    // accepted / started / completed trips already have a final fare and a VAT/commission split
    const accepted = ride.finalFare != null;
    const cfg = accepted ? await getFareConfig(ride.cityId) : null;
    const split = cfg ? splitFare(fare, cfg.vatOn, cfg.commissionPct) : null;
    const oldEarning = (ride.finalFare ?? 0) - ride.vat - ride.commission;
    await db.$transaction([
      db.ride.update({
        where: { id: rideId },
        data: { offeredFare: fare, ...(split ? { finalFare: fare, vat: split.vat, commission: split.commission } : {}) },
      }),
      ...(ride.status === "COMPLETED" && ride.driverId && split
        ? [db.driverProfile.update({ where: { userId: ride.driverId }, data: { earningsTotal: { increment: split.driverEarning - oldEarning } } })]
        : []),
    ]);

    const route = `${ride.stops[0]?.place.nameEn} → ${ride.stops[ride.stops.length - 1]?.place.nameEn}`;
    const body = `${route}: ${sar(old)} → ${sar(fare)}${reason ? ` · ${reason}` : ""}`;
    await notifyMany([
      { userId: ride.passengerId, rideId, type: "FARE_CHANGED", title: "Trip price updated", body, url: `/ride/${rideId}` },
      ...(ride.driverId ? [{ userId: ride.driverId, rideId, type: "FARE_CHANGED", title: "Trip price updated", body, url: `/driver/ride/${rideId}` }] : []),
    ]);
    await audit(me.id, "UPDATE_FARE", "ride", rideId, `${old} → ${fare}${reason ? ` (${reason})` : ""}`);
    revalidatePath(`/admin/bookings/${rideId}`);
    revalidatePath(`/admin/rides/${rideId}`);
    revalidatePath("/admin/bookings");
    return { ok: `Price set to ${sar(fare)}. Passenger${ride.driverId ? " and chauffeur" : ""} notified.` };
  });
}

export async function unassignDriver(rideId: string): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const ride = await db.ride.findUnique({ where: { id: rideId } });
    if (!ride || !ride.driverId || !["ASSIGNED", "ACCEPTED"].includes(ride.status)) throw new Error("Nothing to unassign.");
    const now = new Date();
    await db.$transaction([
      db.assignment.updateMany({ where: { rideId, status: { in: ["PENDING", "ACCEPTED"] } }, data: { status: "CANCELLED", respondedAt: now, note: "Unassigned by admin" } }),
      db.ride.update({ where: { id: rideId }, data: { status: "OPEN", driverId: null, assignedAt: null, acceptedAt: null, finalFare: null } }),
    ]);
    await notify({ userId: ride.driverId, rideId, type: "ASSIGNMENT_REMOVED", title: "Ride removed", body: "The team removed you from this ride.", url: "/driver" });
    await audit(me.id, "UNASSIGN_DRIVER", "ride", rideId);
    revalidatePath(`/admin/bookings/${rideId}`);
    return { ok: "Chauffeur removed. Booking is back in the queue." };
  });
}

// ---------- Places ----------

const placeSchema = z.object({
  nameEn: z.string().trim().min(2, "Enter the English name."),
  nameAr: z.string().trim().optional(),
  cityId: z.string().min(1, "Choose a city."),
  kind: z.string().min(1),
  lat: z.coerce.number().min(16).max(33, "Latitude must be inside Saudi Arabia (16–33)."),
  lng: z.coerce.number().min(34).max(56, "Longitude must be inside Saudi Arabia (34–56)."),
});

export async function savePlace(placeId: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = placeSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  return safe(async () => {
    const me = await admin();
    const d = parsed.data;
    const data = { ...d, nameAr: d.nameAr || null, normalizedName: normalizePlaceName(d.nameEn) };
    if (placeId) {
      await db.place.update({ where: { id: placeId }, data: { ...data, status: fd.get("approve") ? "APPROVED" : undefined } });
      await audit(me.id, "UPDATE_PLACE", "place", placeId, d.nameEn);
    } else {
      const p = await db.place.create({ data: { ...data, status: "APPROVED", createdById: me.id } });
      await audit(me.id, "CREATE_PLACE", "place", p.id, d.nameEn);
    }
    revalidatePath("/admin/places");
    return { ok: placeId ? "Place updated." : "Place added." };
  });
}

export async function approvePlace(placeId: string) {
  const me = await admin();
  await db.place.update({ where: { id: placeId }, data: { status: "APPROVED" } });
  await audit(me.id, "APPROVE_PLACE", "place", placeId);
  revalidatePath("/admin/places");
}

export async function deletePlace(placeId: string): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const used = await db.rideStop.count({ where: { placeId } });
    const onRoutes = await db.driverRoutePoint.count({ where: { placeId } });
    if (used || onRoutes) throw new Error("This place is used in rides or routes. Merge it into another place instead.");
    await db.savedPlace.deleteMany({ where: { placeId } });
    await db.driverProfile.updateMany({ where: { currentPlaceId: placeId }, data: { currentPlaceId: null } });
    const p = await db.place.delete({ where: { id: placeId } });
    await audit(me.id, "DELETE_PLACE", "place", placeId, p.nameEn);
    revalidatePath("/admin/places");
    return { ok: "Place deleted." };
  });
}

/** Merge a duplicate into the main place: all references move over, duplicate is removed. */
export async function mergePlace(fromId: string, intoId: string): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    if (!intoId || fromId === intoId) throw new Error("Choose a different place to merge into.");
    const [from, into] = await Promise.all([db.place.findUnique({ where: { id: fromId } }), db.place.findUnique({ where: { id: intoId } })]);
    if (!from || !into) throw new Error("Place not found.");
    await db.$transaction([
      db.rideStop.updateMany({ where: { placeId: fromId }, data: { placeId: intoId } }),
      db.driverRoutePoint.updateMany({ where: { placeId: fromId }, data: { placeId: intoId } }),
      db.ride.updateMany({ where: { pickupPlaceId: fromId }, data: { pickupPlaceId: intoId } }),
      db.driverProfile.updateMany({ where: { currentPlaceId: fromId }, data: { currentPlaceId: intoId } }),
      db.savedPlace.deleteMany({ where: { placeId: fromId } }),
      db.place.update({ where: { id: intoId }, data: { usageCount: { increment: from.usageCount } } }),
      db.place.delete({ where: { id: fromId } }),
    ]);
    await audit(me.id, "MERGE_PLACE", "place", intoId, `${from.nameEn} → ${into.nameEn}`);
    revalidatePath("/admin/places");
    return { ok: `Merged “${from.nameEn}” into “${into.nameEn}”.` };
  });
}

/** CSV columns: nameEn,nameAr,city,kind,lat,lng */
export async function importPlaces(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const file = fd.get("file") as File | null;
    if (!file || file.size === 0) throw new Error("Choose a CSV file.");
    const text = await file.text();
    const cities = await db.city.findMany();
    let added = 0;
    let skipped = 0;
    for (const line of text.split(/\r?\n/).slice(1)) {
      const cols = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
      if (cols.length < 6 || !cols[0]) continue;
      const [nameEn, nameAr, cityName, kind, lat, lng] = cols;
      const city = cities.find((c) => c.nameEn.toLowerCase() === cityName.toLowerCase());
      const la = Number(lat);
      const lo = Number(lng);
      if (!city || !Number.isFinite(la) || !Number.isFinite(lo)) {
        skipped++;
        continue;
      }
      const normalizedName = normalizePlaceName(nameEn);
      const exists = await db.place.findUnique({ where: { normalizedName_cityId: { normalizedName, cityId: city.id } } });
      if (exists) {
        skipped++;
        continue;
      }
      await db.place.create({ data: { nameEn, nameAr: nameAr || null, normalizedName, cityId: city.id, kind: kind || "landmark", lat: la, lng: lo, createdById: me.id } });
      added++;
    }
    await audit(me.id, "IMPORT_PLACES", "place", null, `${added} added, ${skipped} skipped`);
    revalidatePath("/admin/places");
    return { ok: `${added} places added, ${skipped} skipped (duplicates or invalid rows).` };
  });
}

// ---------- Fares & traffic ----------

export async function saveFareConfig(cityId: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    // base / per km / waiting are set per car type now; keep the old columns if the form doesn't send them
    const opt = (k: string) => (fd.has(k) ? { [k]: num(fd, k) } : {});
    const data = {
      ...opt("base"),
      ...opt("perKm"),
      ...opt("perBreakMin"),
      perStop: num(fd, "perStop"),
      minFare: num(fd, "minFare"),
      minPct: num(fd, "minPct"),
      roadFactor: num(fd, "roadFactor"),
      avgSpeed: num(fd, "avgSpeed"),
      commissionPct: num(fd, "commissionPct"),
      highTrafficMult: num(fd, "highTrafficMult"),
      vatOn: fd.get("vatOn") === "on",
    };
    if (data.minPct < 0 || data.minPct > 90) throw new Error("Lowest offer percentage looks wrong.");
    if (data.roadFactor < 1 || data.roadFactor > 2.5) throw new Error("Road factor should be between 1.0 and 2.5.");
    if (cityId) {
      await db.fareConfig.upsert({ where: { cityId }, create: { cityId, ...data }, update: data });
    } else {
      const global = await db.fareConfig.findFirst({ where: { cityId: null } });
      if (global) await db.fareConfig.update({ where: { id: global.id }, data });
      else await db.fareConfig.create({ data });
    }
    await audit(me.id, "UPDATE_FARES", "fare", cityId ?? "global", JSON.stringify(data));
    revalidatePath("/admin/fares");
    revalidatePath("/admin/riyadh");
    revalidatePath("/admin/intercity");
    return { ok: "Fare settings saved. New requests use them immediately." };
  });
}

export async function resetCityFare(cityId: string) {
  const me = await admin();
  await db.fareConfig.deleteMany({ where: { cityId } });
  await audit(me.id, "RESET_CITY_FARES", "fare", cityId);
  revalidatePath("/admin/fares");
  revalidatePath("/admin/riyadh");
  revalidatePath("/admin/intercity");
}

export async function setHighTraffic(cityId: string, on: boolean) {
  const me = await admin();
  const existing = await db.fareConfig.findUnique({ where: { cityId } });
  if (existing) await db.fareConfig.update({ where: { cityId }, data: { highTrafficNow: on } });
  else {
    const global = await db.fareConfig.findFirst({ where: { cityId: null } });
    const rest = global ? Object.fromEntries(Object.entries(global).filter(([k]) => k !== "id" && k !== "cityId")) : {};
    await db.fareConfig.create({ data: { ...rest, cityId, highTrafficNow: on } });
  }
  await audit(me.id, on ? "HIGH_TRAFFIC_ON" : "HIGH_TRAFFIC_OFF", "city", cityId);
  revalidatePath("/admin/fares");
  revalidatePath("/admin/riyadh");
  revalidatePath("/admin/intercity");
}

export async function addTrafficWindow(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const cityId = String(fd.get("cityId") ?? "");
    const days = fd.getAll("days").map(Number);
    const start = String(fd.get("start") ?? "");
    const end = String(fd.get("end") ?? "");
    const multiplier = num(fd, "multiplier");
    if (!cityId || !days.length || !start || !end) throw new Error("Fill city, days and times.");
    if (multiplier < 1 || multiplier > 3) throw new Error("Multiplier should be between 1.0 and 3.0.");
    await db.trafficWindow.create({ data: { cityId, days: JSON.stringify(days), start, end, multiplier, label: String(fd.get("label") || "Peak hours") } });
    await audit(me.id, "ADD_TRAFFIC_WINDOW", "city", cityId, `${start}-${end} ×${multiplier}`);
    revalidatePath("/admin/fares");
    revalidatePath("/admin/riyadh");
    revalidatePath("/admin/intercity");
    return { ok: "Traffic window added." };
  });
}

export async function deleteTrafficWindow(id: string) {
  const me = await admin();
  await db.trafficWindow.delete({ where: { id } });
  await audit(me.id, "DELETE_TRAFFIC_WINDOW", "traffic", id);
  revalidatePath("/admin/fares");
  revalidatePath("/admin/riyadh");
  revalidatePath("/admin/intercity");
}

// ---------- Service zones ----------

export async function saveZone(id: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const name = String(fd.get("name") ?? "").trim().slice(0, 60);
    const radiusKm = num(fd, "radiusKm");
    const lat = num(fd, "lat");
    const lng = num(fd, "lng");
    if (!name) throw new Error("Give the zone a name.");
    if (!(radiusKm >= 1 && radiusKm <= 150)) throw new Error("Radius should be 1–150 km.");
    if (!(lat > 15 && lat < 33 && lng > 34 && lng < 56)) throw new Error("Choose a centre inside Saudi Arabia (pick a place or enter coordinates).");
    if (id) {
      await db.serviceZone.update({ where: { id }, data: { name, radiusKm, lat, lng } });
    } else {
      const cityId = String(fd.get("cityId") ?? "");
      if (!(await db.city.findUnique({ where: { id: cityId } }))) throw new Error("Choose a city.");
      await db.serviceZone.create({ data: { cityId, name, radiusKm, lat, lng } });
    }
    await audit(me.id, id ? "UPDATE_ZONE" : "ADD_ZONE", "zone", id ?? name, `${radiusKm} km @ ${lat},${lng}`);
    revalidatePath("/admin/fares");
    revalidatePath("/admin/riyadh");
    revalidatePath("/admin/intercity");
    return { ok: id ? "Zone saved." : "Zone added. Bookings inside it are accepted now." };
  });
}

export async function toggleZone(id: string, enabled: boolean) {
  const me = await admin();
  await db.serviceZone.update({ where: { id }, data: { enabled } });
  await audit(me.id, enabled ? "ENABLE_ZONE" : "DISABLE_ZONE", "zone", id);
  revalidatePath("/admin/fares");
  revalidatePath("/admin/riyadh");
  revalidatePath("/admin/intercity");
}

export async function deleteZone(id: string) {
  const me = await admin();
  await db.serviceZone.delete({ where: { id } });
  await audit(me.id, "DELETE_ZONE", "zone", id);
  revalidatePath("/admin/fares");
  revalidatePath("/admin/riyadh");
  revalidatePath("/admin/intercity");
}

// ---------- In-city fares per car type ----------

const CAT_FIELDS = ["minFare", "base", "perKm", "waitPerMin", "trafficPerMin"] as const;

export async function saveCategoryFares(cityId: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const cats = await db.carCategory.findMany({ where: { enabled: true } });
    for (const c of cats) {
      const data = Object.fromEntries(CAT_FIELDS.map((k) => [k, num(fd, `${c.id}.${k}`)])) as Record<(typeof CAT_FIELDS)[number], number>;
      if (Object.values(data).some((v) => !Number.isFinite(v) || v < 0)) throw new Error(`${c.name}: enter every price (0 or more).`);
      if (data.perKm <= 0) throw new Error(`${c.name}: price per km must be more than 0.`);
      const row = await db.categoryFare.findFirst({ where: { cityId, categoryId: c.id } });
      if (row) await db.categoryFare.update({ where: { id: row.id }, data });
      else await db.categoryFare.create({ data: { ...data, cityId, categoryId: c.id } });
    }
    await audit(me.id, "UPDATE_CATEGORY_FARES", "fare", cityId ?? "default");
    revalidatePath("/admin/fares");
    revalidatePath("/admin/riyadh");
    revalidatePath("/admin/intercity");
    return { ok: "In-city fares saved. New bookings use them immediately." };
  });
}

export async function resetCategoryFares(cityId: string) {
  const me = await admin();
  await db.categoryFare.deleteMany({ where: { cityId } });
  await audit(me.id, "RESET_CATEGORY_FARES", "fare", cityId);
  revalidatePath("/admin/fares");
  revalidatePath("/admin/riyadh");
  revalidatePath("/admin/intercity");
}

// ---------- City to city ----------

export async function saveIntercity(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const base = num(fd, "base");
    const minFare = num(fd, "minFare");
    const waitPerMin = num(fd, "waitPerMin");
    if ([base, minFare, waitPerMin].some((v) => !Number.isFinite(v) || v < 0)) throw new Error("Base, minimum and waiting charge must be 0 or more.");
    const ups = fd.getAll("tierUpTo").map((v) => String(v).trim());
    const rates = fd.getAll("tierPerKm").map(Number);
    const tiers = rates.map((perKm, i) => ({ upToKm: i === rates.length - 1 || !ups[i] ? null : Number(ups[i]), perKm }));
    if (!tiers.length) throw new Error("Add at least one distance band.");
    let prev = 0;
    for (const [i, t] of tiers.entries()) {
      if (!(t.perKm > 0)) throw new Error(`Band ${i + 1}: price per km must be more than 0.`);
      if (t.upToKm != null) {
        if (!(t.upToKm > prev)) throw new Error(`Band ${i + 1}: "up to" must be more than ${prev} km.`);
        prev = t.upToKm;
      }
    }
    const row = await db.intercityFare.findFirst();
    const data = { base, minFare, waitPerMin, tiers: JSON.stringify(tiers) };
    if (row) await db.intercityFare.update({ where: { id: row.id }, data });
    else await db.intercityFare.create({ data });
    // car-type multipliers (used for city to city and hourly)
    for (const c of await db.carCategory.findMany({ where: { enabled: true } })) {
      const m = num(fd, `mult.${c.id}`);
      if (Number.isFinite(m) && m > 0 && m <= 5 && m !== c.multiplier) await db.carCategory.update({ where: { id: c.id }, data: { multiplier: m } });
    }
    await audit(me.id, "UPDATE_INTERCITY_FARES", "fare", "intercity", data.tiers);
    revalidatePath("/admin/fares");
    revalidatePath("/admin/riyadh");
    revalidatePath("/admin/intercity");
    return { ok: "City to city fares saved." };
  });
}

// ---------- Dispatch settings ----------

export async function saveDispatch(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const values: Record<string, number> = {};
    // only the fields on the form (the dispatch switch lives on the bookings page)
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      if (!fd.has(key)) continue;
      const v = num(fd, key);
      if (v < 0) throw new Error(`${key} can't be negative.`);
      values[key] = v;
    }
    if (values.maxDestinations < 1 || values.maxDestinations > 10) throw new Error("Max destinations must be 1–10.");
    if (Math.max(values.riyadhMinLeadMin, values.hourlyMinLeadMin, values.minLeadMin) > values.intercityMinLeadMin) throw new Error("Inside-city and hourly minimums should not be longer than the city to city minimum.");
    if (values.arriveRadiusM != null && (values.arriveRadiusM < 50 || values.arriveRadiusM > 5000)) throw new Error("Arrival radius must be 50–5000 m.");
    if (values.extraFreeM != null && values.extraFreeM < 100) throw new Error("Free distance around the drop-off must be at least 100 m (GPS is not more exact than that).");
    if (values.hourlyRate <= 0) throw new Error("Hourly rate must be more than 0.");
    if (values.hourlyMinHours < 1 || values.hourlyMaxHours > 24 || values.hourlyMinHours > values.hourlyMaxHours) throw new Error("Hourly bookings: shortest 1+ hours, longest up to 24, shortest ≤ longest.");
    await saveSettings(values);
    await audit(me.id, "UPDATE_DISPATCH", "settings", null, JSON.stringify(values));
    revalidatePath("/admin/dispatch");
    revalidatePath("/admin/hourly");
    return { ok: "Dispatch settings saved." };
  });
}

// ---------- Catalogue ----------

export async function toggleCity(id: string, enabled: boolean) {
  const me = await admin();
  await db.city.update({ where: { id }, data: { enabled } });
  await audit(me.id, enabled ? "ENABLE_CITY" : "DISABLE_CITY", "city", id);
  revalidatePath("/admin/catalog");
  revalidatePath("/admin/fares");
  revalidatePath("/admin/riyadh");
  revalidatePath("/admin/intercity");
}

export async function addCity(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const nameEn = String(fd.get("nameEn") ?? "").trim();
    const nameAr = String(fd.get("nameAr") ?? "").trim();
    const lat = num(fd, "lat");
    const lng = num(fd, "lng");
    if (!nameEn || !nameAr) throw new Error("Enter English and Arabic names.");
    const city = await db.city.create({ data: { nameEn, nameAr, lat, lng } });
    // a starting service zone so the new city can take bookings (edit it in Fares & traffic → Service zones)
    await db.serviceZone.create({ data: { cityId: city.id, name: `${nameEn} service area`, lat, lng, radiusKm: 20 } });
    await db.place.create({ data: { nameEn: `${nameEn} City Centre`, nameAr: `وسط ${nameAr}`, normalizedName: normalizePlaceName(`${nameEn} City Centre`), cityId: city.id, kind: "district", lat, lng } });
    await audit(me.id, "ADD_CITY", "city", city.id, nameEn);
    revalidatePath("/admin/catalog");
    return { ok: `${nameEn} added.` };
  });
}

export async function saveCategory(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    await db.carCategory.update({
      where: { id },
      data: { name: String(fd.get("name")), minSeats: num(fd, "minSeats"), multiplier: num(fd, "multiplier"), enabled: fd.get("enabled") === "on" },
    });
    await audit(me.id, "UPDATE_CATEGORY", "category", id);
    revalidatePath("/admin/catalog");
    return { ok: "Saved." };
  });
}

export async function addService(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const label = String(fd.get("label") ?? "").trim();
    if (label.length < 3) throw new Error("Enter a service name.");
    const key = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    await db.service.create({ data: { key, label } });
    await audit(me.id, "ADD_SERVICE", "service", key, label);
    revalidatePath("/admin/catalog");
    return { ok: "Service added." };
  });
}

export async function toggleService(id: string, enabled: boolean) {
  const me = await admin();
  await db.service.update({ where: { id }, data: { enabled } });
  await audit(me.id, enabled ? "ENABLE_SERVICE" : "DISABLE_SERVICE", "service", id);
  revalidatePath("/admin/catalog");
}

// ---------- Reports ----------

export async function resolveReport(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const note = String(fd.get("note") ?? "").trim();
    const r = await db.report.update({ where: { id }, data: { status: "RESOLVED", adminNote: note || null } });
    await notify({ userId: r.reporterId, type: "REPORT_RESOLVED", title: "Your report was reviewed", body: note || "Thank you. Our team has handled your report.", url: null });
    await audit(me.id, "RESOLVE_REPORT", "report", id, note);
    revalidatePath("/admin/reports");
    return { ok: "Report resolved." };
  });
}

// ---------- Broadcast ----------

export async function broadcast(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const audience = String(fd.get("audience"));
    const cityId = String(fd.get("cityId") ?? "") || undefined;
    const title = String(fd.get("title") ?? "").trim();
    const body = String(fd.get("body") ?? "").trim();
    if (title.length < 3 || body.length < 3) throw new Error("Write a title and a message.");
    const roles = audience === "DRIVERS" ? ["DRIVER"] : audience === "PASSENGERS" ? ["PASSENGER"] : ["DRIVER", "PASSENGER"];
    const users = await db.user.findMany({ where: { role: { in: roles as ("DRIVER" | "PASSENGER")[] }, status: "ACTIVE", ...(cityId ? { cityId } : {}) }, select: { id: true } });
    await notifyMany(users.map((u) => ({ userId: u.id, type: "BROADCAST", title, body })));
    await audit(me.id, "BROADCAST", "notification", null, `${audience}${cityId ? ` in ${cityId}` : ""}: ${title} (${users.length})`);
    return { ok: `Sent to ${users.length} users.` };
  });
}

// ---------- Admin accounts ----------

export async function addAdmin(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await superAdmin();
    const name = String(fd.get("name") ?? "").trim();
    const email = String(fd.get("email") ?? "").trim().toLowerCase();
    const phone = normalizeSaudiPhone(String(fd.get("phone") ?? ""));
    const password = String(fd.get("password") ?? "");
    if (name.length < 3 || !email.includes("@")) throw new Error("Enter name and email.");
    if (password.length < 8) throw new Error("Password must be at least 8 characters.");
    const u = await db.user.create({ data: { role: "ADMIN", name, email, phone, passwordHash: await bcrypt.hash(password, 10) } });
    await audit(me.id, "ADD_ADMIN", "user", u.id, email);
    revalidatePath("/admin/admins");
    return { ok: `${name} can now log in as admin.` };
  });
}

export async function removeAdmin(userId: string) {
  const me = await superAdmin();
  const u = await db.user.findUnique({ where: { id: userId } });
  if (!u || u.role !== "ADMIN") throw new Error("Not an admin.");
  await db.user.update({ where: { id: userId }, data: { status: "SUSPENDED" } });
  await audit(me.id, "REMOVE_ADMIN", "user", userId, u.email ?? undefined);
  revalidatePath("/admin/admins");
}

/** Hourly chauffeur controls (Admin → Hourly bookings): on/off, rate, shortest/longest booking, lead time. */
export async function saveHourly(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    const values = {
      hourlyEnabled: fd.get("hourlyEnabled") === "on" ? 1 : 0,
      hourlyRate: num(fd, "hourlyRate"),
      hourlyMinCharge: num(fd, "hourlyMinCharge"),
      hourlyOvertimeStepMin: Math.round(num(fd, "hourlyOvertimeStepMin")),
      hourlyMinHours: Math.round(num(fd, "hourlyMinHours")),
      hourlyMaxHours: Math.round(num(fd, "hourlyMaxHours")),
      hourlyMinLeadMin: Math.round(num(fd, "hourlyMinLeadMin")),
    };
    const s = await getSettings();
    if (values.hourlyRate <= 0) throw new Error("Hourly rate must be more than 0.");
    if (values.hourlyMinHours < 1 || values.hourlyMaxHours > 24 || values.hourlyMinHours > values.hourlyMaxHours) throw new Error("Shortest booking 1+ hours, longest up to 24, shortest ≤ longest.");
    if (values.hourlyMinCharge < 0) throw new Error("Minimum charge can't be negative.");
    if (values.hourlyOvertimeStepMin < 1 || values.hourlyOvertimeStepMin > 240) throw new Error("Overtime block must be 1–240 minutes.");
    if (values.hourlyMinLeadMin < 0) throw new Error("Lead time can't be negative.");
    if (values.hourlyMinLeadMin > s.intercityMinLeadMin) throw new Error("Hourly lead time should not be longer than the city to city minimum.");
    await saveSettings(values);
    await audit(me.id, "UPDATE_HOURLY", "settings", null, JSON.stringify(values));
    revalidatePath("/admin/hourly");
    revalidatePath("/admin/fares");
    revalidatePath("/admin/riyadh");
    revalidatePath("/admin/intercity");
    revalidatePath("/admin/dispatch");
    return { ok: values.hourlyEnabled ? "Hourly settings saved." : "Saved. Hourly booking is switched off for passengers." };
  });
}

/**
 * The bookings switch. On: every new booking waits in the admin panel for an admin to assign.
 * Off: bookings are offered straight to active chauffeurs of the same car type; the first to accept gets it.
 */
export async function setAdminDispatch(on: boolean): Promise<ActionState> {
  return safe(async () => {
    const me = await admin();
    await saveSettings({ adminDispatch: on ? 1 : 0 });
    await audit(me.id, "SET_DISPATCH_MODE", "settings", null, on ? "admin assigns" : "auto: offered to chauffeurs by car type");
    revalidatePath("/admin/bookings");
    return { ok: on ? "Admin mode on: new bookings wait here for you to assign." : "Admin mode off: bookings go straight to chauffeurs of each car type." };
  });
}

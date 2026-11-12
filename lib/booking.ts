import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { BookingConfig, BookingInit } from "@/components/passenger/BookingFlow";
import type { PlaceValue } from "@/components/PlaceInput";
import { db } from "@/lib/db";
import { haversineKm } from "@/lib/geo";
import type { RideStatus } from "@/lib/generated/prisma/enums";
import { getRiyadh, getRiyadhDistricts } from "@/lib/riyadh";
import { getSettings } from "@/lib/settings";
import { parseJSON } from "@/lib/utils";

type PlaceRow = { id: string; nameEn: string; nameAr: string | null; kind: string; cityId: string; lat: number; lng: number; city: { nameEn: string } };
export const toPlaceValue = (p: PlaceRow): PlaceValue => ({ id: p.id, nameEn: p.nameEn, nameAr: p.nameAr, kind: p.kind, cityId: p.cityId, cityName: p.city.nameEn, lat: p.lat, lng: p.lng });

export const ACTIVE_STATUSES: RideStatus[] = ["OPEN", "ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"];

/** The passenger's in-progress ride, if any (only one at a time). */
export function getActiveRide(userId: string) {
  return db.ride.findFirst({
    where: { passengerId: userId, status: { in: ACTIVE_STATUSES } },
    include: { stops: { include: { place: true }, orderBy: { order: "asc" } } },
    orderBy: { createdAt: "desc" },
  });
}

/** Saved places first, then places from past trips (deduplicated, most recent first). */
export async function getRecentPlaces(userId: string): Promise<PlaceValue[]> {
  const [saved, recentStops] = await Promise.all([
    db.savedPlace.findMany({ where: { userId }, include: { place: { include: { city: true } } } }),
    db.rideStop.findMany({
      where: { ride: { passengerId: userId } },
      include: { place: { include: { city: true } } },
      orderBy: { ride: { createdAt: "desc" } },
      take: 40,
    }),
  ]);
  const seen = new Set<string>();
  const out: PlaceValue[] = [];
  for (const p of [...saved.map((s) => s.place), ...recentStops.map((s) => s.place)]) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(toPlaceValue(p));
  }
  return out;
}

/** A real photo for a car category, if one was dropped in public/cars/<key>.(webp|jpg|jpeg|png). */
export function carPhoto(key: string): string | null {
  for (const ext of ["webp", "jpg", "jpeg", "png"]) {
    if (fs.existsSync(path.join(process.cwd(), "public", "cars", `${key}.${ext}`))) return `/cars/${key}.${ext}`;
  }
  return null;
}

export async function getBookingConfig(user: { id: string; cityId: string | null; gender: string | null }): Promise<BookingConfig> {
  const [categories, services, settings, districts, riyadh, recent] = await Promise.all([
    db.carCategory.findMany({ where: { enabled: true }, orderBy: { sort: "asc" } }),
    db.service.findMany({ where: { enabled: true, key: { not: "women_only" } } }),
    getSettings(),
    getRiyadhDistricts(),
    getRiyadh(),
    getRecentPlaces(user.id),
  ]);
  return {
    cityId: user.cityId,
    riyadhCityId: riyadh?.id ?? null,
    isFemale: user.gender === "FEMALE",
    maxDestinations: settings.maxDestinations,
    minLeadMin: settings.minLeadMin,
    intercityMinLeadMin: settings.intercityMinLeadMin,
    riyadhMinLeadMin: settings.riyadhMinLeadMin,
    hourlyMinLeadMin: settings.hourlyMinLeadMin,
    hourly: { minHours: settings.hourlyMinHours, maxHours: settings.hourlyMaxHours, ratePerHour: settings.hourlyRate },
    districts,
    categories: categories.map((c) => ({ id: c.id, key: c.key, name: c.name, seats: c.minSeats, multiplier: c.multiplier, photo: carPhoto(c.key) })),
    services: services.map((s) => ({ key: s.key, label: s.label })),
    recent,
  };
}

/** Prefill from a past ride ("book again"). */
export async function getRebookInit(userId: string, rideId: string): Promise<BookingInit | null> {
  const r = await db.ride.findFirst({
    where: { id: rideId, passengerId: userId },
    include: { stops: { include: { place: { include: { city: true } } }, orderBy: { order: "asc" } } },
  });
  if (!r) return null;
  return {
    tripType: r.tripType === "RIYADH_DISTRICT" || r.tripType === "HOURLY" ? r.tripType : "STANDARD",
    hours: r.tripType === "HOURLY" ? Math.round(r.minutes / 60) : undefined,
    places: r.stops.map((s) => toPlaceValue(s.place)),
    breaks: r.stops.map((s) => s.breakMinutes),
    seats: r.seats,
    categoryId: r.categoryId,
    acRequired: r.acRequired,
    womenOnly: r.womenOnly,
    services: parseJSON<string[]>(r.services, []),
  };
}

/** Prefill a destination (and matching trip type) from a place id. */
/**
 * Pickup pinned on the home map: `pin` is "lat,lng", `placeId` the nearest place the picker snapped to.
 * The pin must sit near that place, otherwise it is ignored.
 */
export async function getPinInit(placeId: string, pin: string): Promise<BookingInit | null> {
  const [lat, lng] = pin.split(",").map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 16 || lat > 33 || lng < 34 || lng > 56) return null;
  const p = await db.place.findUnique({ where: { id: placeId }, include: { city: true } });
  if (!p || haversineKm({ lat, lng }, p) > 25) return null;
  return { places: [toPlaceValue(p)], pin: { lat, lng } };
}

export async function getDestinationInit(placeId: string): Promise<BookingInit | null> {
  const p = await db.place.findUnique({ where: { id: placeId }, include: { city: true } });
  if (!p) return null;
  return { tripType: p.city.nameEn === "Riyadh" ? "RIYADH_DISTRICT" : "STANDARD", destination: toPlaceValue(p) };
}

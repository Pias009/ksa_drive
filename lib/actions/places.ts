"use server";

import { authUser } from "@/lib/auth";
import { createCustomPlace, importOnlinePlace } from "@/lib/places";
import { db } from "@/lib/db";

export type NewPlaceResult = { error?: string; place?: { id: string; nameEn: string; nameAr: string | null; kind: string; cityId: string; cityName: string; status: string; lat: number; lng: number } };

/** A user typed a place that isn't in the database: save it (pending admin review). */
export async function addPlace(name: string, areaPlaceId: string): Promise<NewPlaceResult> {
  try {
    const user = await authUser();
    const p = await createCustomPlace(name, areaPlaceId, user.id);
    const city = await db.city.findUnique({ where: { id: p.cityId } });
    return { place: { id: p.id, nameEn: p.nameEn, nameAr: p.nameAr, kind: p.kind, cityId: p.cityId, cityName: city?.nameEn ?? "", status: p.status, lat: p.lat, lng: p.lng } };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not save place." };
  }
}

/** The person picked a search result found on OpenStreetMap: save it at its real location. */
export async function importPlace(ref: string): Promise<NewPlaceResult> {
  try {
    const user = await authUser();
    const p = await importOnlinePlace(ref, user.id);
    const city = await db.city.findUnique({ where: { id: p.cityId } });
    return { place: { id: p.id, nameEn: p.nameEn, nameAr: p.nameAr, kind: p.kind, cityId: p.cityId, cityName: city?.nameEn ?? "", status: p.status, lat: p.lat, lng: p.lng } };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not save place." };
  }
}

export async function savePlaceForUser(placeId: string, label: string) {
  const user = await authUser(["PASSENGER"]);
  const clean = label.trim().slice(0, 30) || "Saved";
  await db.savedPlace.upsert({
    where: { userId_label: { userId: user.id, label: clean } },
    create: { userId: user.id, placeId, label: clean },
    update: { placeId },
  });
}

export async function removeSavedPlace(id: string) {
  const user = await authUser(["PASSENGER"]);
  await db.savedPlace.deleteMany({ where: { id, userId: user.id } });
}

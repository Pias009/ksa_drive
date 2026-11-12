import "server-only";
import { db } from "@/lib/db";

// "Inside Riyadh" trips: every stop is a place in Riyadh city. The passenger picks
// real places (malls, centres, landmarks); district names are kept for older rides and pins.

export const RIYADH = "Riyadh";

export async function getRiyadh() {
  return db.city.findUnique({ where: { nameEn: RIYADH } });
}

export async function getRiyadhDistricts() {
  const city = await getRiyadh();
  if (!city) return [];
  return db.place.findMany({
    where: { cityId: city.id, kind: "district", status: "APPROVED" },
    select: { id: true, nameEn: true, nameAr: true, lat: true, lng: true, cityId: true },
    orderBy: { nameEn: "asc" },
  });
}

/** True if every place is in Riyadh city. */
export async function allInRiyadh(placeIds: string[]) {
  const city = await getRiyadh();
  if (!city) return false;
  const count = await db.place.count({ where: { id: { in: placeIds }, cityId: city.id } });
  return count === new Set(placeIds).size;
}

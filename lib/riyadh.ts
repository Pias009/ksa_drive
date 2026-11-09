import "server-only";
import { db } from "@/lib/db";

// Inside Riyadh, short-notice trips go district to district: pickup and drop-off
// are chosen from the list of Riyadh district names only.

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

/** True if every place is an approved Riyadh district. */
export async function allRiyadhDistricts(placeIds: string[]) {
  const city = await getRiyadh();
  if (!city) return false;
  const count = await db.place.count({ where: { id: { in: placeIds }, cityId: city.id, kind: "district", status: "APPROVED" } });
  return count === new Set(placeIds).size;
}

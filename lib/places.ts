import "server-only";
import { db } from "@/lib/db";
import { normalizePlaceName } from "@/lib/geo";

export type PlaceOption = {
  id: string;
  nameEn: string;
  nameAr: string | null;
  kind: string;
  cityId: string;
  cityName: string;
  status: string;
  lat: number;
  lng: number;
};

export async function searchPlaces(q: string, cityId?: string | null, limit = 8): Promise<PlaceOption[]> {
  const term = q.trim();
  const norm = normalizePlaceName(term);
  const places = await db.place.findMany({
    where: {
      ...(cityId ? { cityId } : {}),
      ...(term
        ? {
            OR: [
              { nameEn: { contains: term } },
              { nameAr: { contains: term } },
              ...(norm ? [{ normalizedName: { contains: norm } }] : []),
            ],
          }
        : {}),
    },
    include: { city: true },
    orderBy: [{ usageCount: "desc" }, { nameEn: "asc" }],
    take: limit,
  });
  return places.map((p) => ({
    id: p.id,
    nameEn: p.nameEn,
    nameAr: p.nameAr,
    kind: p.kind,
    cityId: p.cityId,
    cityName: p.city.nameEn,
    status: p.status,
    lat: p.lat,
    lng: p.lng,
  }));
}

/**
 * Save a place name typed by a user. It inherits the coordinates of the area
 * (existing place) the user says it belongs to, so distance/fare still work.
 * Pending until an admin approves it, but usable immediately.
 */
export async function createCustomPlace(name: string, areaPlaceId: string, userId: string) {
  const area = await db.place.findUnique({ where: { id: areaPlaceId } });
  if (!area) throw new Error("Choose the area this place is in.");
  const clean = name.trim().replace(/\s+/g, " ").slice(0, 80);
  if (clean.length < 3) throw new Error("Place name is too short.");
  const normalizedName = normalizePlaceName(clean);
  const existing = await db.place.findUnique({
    where: { normalizedName_cityId: { normalizedName, cityId: area.cityId } },
  });
  if (existing) return existing;
  return db.place.create({
    data: {
      nameEn: clean,
      normalizedName,
      cityId: area.cityId,
      kind: "custom",
      lat: area.lat,
      lng: area.lng,
      parentPlaceId: area.id,
      status: "PENDING",
      createdById: userId,
    },
  });
}

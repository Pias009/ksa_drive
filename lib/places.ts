import "server-only";
import { db } from "@/lib/db";
import { haversineKm, normalizePlaceName } from "@/lib/geo";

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

/**
 * `exclude` drops a kind (e.g. "district" for the inside-Riyadh search, which lists only real places).
 * `near` sorts by distance to that point instead of popularity (places around the pickup / pin).
 */
export async function searchPlaces(
  q: string,
  cityId?: string | null,
  limit = 8,
  opts: { exclude?: string | null; near?: { lat: number; lng: number } | null } = {},
): Promise<PlaceOption[]> {
  const term = q.trim();
  const norm = normalizePlaceName(term);
  const found = await db.place.findMany({
    where: {
      city: { enabled: true }, // switched-off cities disappear from search
      ...(cityId ? { cityId } : {}),
      ...(opts.exclude ? { kind: { not: opts.exclude } } : {}),
      ...(term
        ? {
            OR: [
              { nameEn: { contains: term, mode: "insensitive" } },
              { nameAr: { contains: term, mode: "insensitive" } },
              ...(norm ? [{ normalizedName: { contains: norm, mode: "insensitive" as const } }] : []),
            ],
          }
        : {}),
    },
    include: { city: true },
    orderBy: [{ usageCount: "desc" }, { nameEn: "asc" }],
    take: opts.near ? 300 : limit,
  });
  const near = opts.near;
  const places = near ? found.sort((a, b) => haversineKm(near, a) - haversineKm(near, b)).slice(0, limit) : found;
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

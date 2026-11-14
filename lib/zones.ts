import "server-only";
import { db } from "@/lib/db";
import { haversineKm } from "@/lib/geo";

type Pt = { lat: number; lng: number };

/** Enabled zones of enabled cities (optionally one city). */
export async function activeZones(cityId?: string | null) {
  return db.serviceZone.findMany({
    where: { enabled: true, city: { enabled: true }, ...(cityId ? { cityId } : {}) },
    include: { city: { select: { nameEn: true } } },
  });
}

export const inZone = (p: Pt, z: Pt & { radiusKm: number }) => haversineKm(p, z) <= z.radiusKm;

/** The active zone that contains this point (in that city, if given), or null. */
export async function zoneAt(p: Pt, cityId?: string | null) {
  const zones = await activeZones(cityId);
  return zones.find((z) => inZone(p, z)) ?? null;
}

/** Ids of the cities whose active zones contain this point (zones can overlap, e.g. Dammam and Khobar). */
export async function citiesServing(p: Pt): Promise<string[]> {
  const zones = await activeZones();
  return [...new Set(zones.filter((z) => inZone(p, z)).map((z) => z.cityId))];
}

/**
 * Throws a passenger-friendly error unless every point is inside an active service zone of its own city.
 * Used by every quote, so it also guards ride creation.
 */
export async function assertServed(points: (Pt & { cityId: string; name: string })[]) {
  const cityIds = [...new Set(points.map((p) => p.cityId))];
  const cities = await db.city.findMany({ where: { id: { in: cityIds } }, select: { id: true, nameEn: true, enabled: true } });
  const zones = await activeZones();
  for (const p of points) {
    const city = cities.find((c) => c.id === p.cityId);
    if (!city?.enabled) throw new Error(`We don't serve ${city?.nameEn ?? "this city"} right now.`);
    if (!zones.some((z) => z.cityId === p.cityId && inZone(p, z))) {
      throw new Error(`${p.name} is outside our service area in ${city.nameEn}. Choose a place inside the city.`);
    }
  }
}

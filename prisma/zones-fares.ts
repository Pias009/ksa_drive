// Starting values for service zones and fares. Safe to re-run (used by the seed and scripts/setup-zones-fares.ts).
// - One service zone per city (centre = city centre, radius covers every saved place + 5 km).
// - In-city fares per car type, taken from today's rates × the car-type multiplier, so prices don't jump.
// - One city-to-city fare row with distance bands.
// Nothing that already exists is changed.
import type { PrismaClient } from "@prisma/client";
import type { withNullDefaults } from "../lib/prisma-nulls";

const rad = (d: number) => (d * Math.PI) / 180;
function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
const r2 = (n: number) => Math.round(n * 100) / 100;
const ZONE_NAMES: Record<string, string> = { Buraidah: "Al-Qassim (Buraidah & Unaizah)" };

export async function setupZonesAndFares(db: PrismaClient | ReturnType<typeof withNullDefaults>) {
  // 1. zones
  for (const c of await db.city.findMany({ include: { places: { select: { lat: true, lng: true } }, zones: true } })) {
    if (c.zones.length) continue;
    const far = Math.max(0, ...c.places.map((p) => km(c, p)));
    const radiusKm = Math.max(20, Math.ceil(far + 5));
    await db.serviceZone.create({ data: { cityId: c.id, name: ZONE_NAMES[c.nameEn] ?? `${c.nameEn} service area`, lat: c.lat, lng: c.lng, radiusKm } });
    console.log(`zone  ${c.nameEn}: ${radiusKm} km`);
  }

  // 2. in-city fares per car type (default row + one per city that had its own rates)
  const cats = await db.carCategory.findMany({ where: { enabled: true } });
  const configs = await db.fareConfig.findMany();
  for (const cfg of configs) {
    for (const cat of cats) {
      const exists = await db.categoryFare.findFirst({ where: { cityId: cfg.cityId, categoryId: cat.id } });
      if (exists) continue;
      const m = cat.multiplier;
      await db.categoryFare.create({
        data: {
          cityId: cfg.cityId,
          categoryId: cat.id,
          minFare: Math.round(cfg.minFare * m),
          base: r2(cfg.base * m),
          perKm: r2(cfg.perKm * m),
          waitPerMin: r2(cfg.perBreakMin * m),
          trafficPerMin: r2(0.5 * m),
        },
      });
      console.log(`fare  ${cfg.cityId ?? "default"} · ${cat.name}`);
    }
  }

  // 3. city to city
  if (!(await db.intercityFare.findFirst())) {
    await db.intercityFare.create({ data: {} });
    console.log("intercity fare row created");
  }
}


import "server-only";
import { db } from "@/lib/db";
import { computeFare, type FareQuote } from "@/lib/fare";
import { haversineKm, pathKm } from "@/lib/geo";
import { getFareConfig, getTraffic, ratesOf } from "@/lib/settings";

export type QuoteRequest = {
  placeIds: string[]; // pickup, ...destinations in order
  breaks: number[]; // break minutes at each destination except the last (same length as placeIds; [0] ignored)
  categoryId?: string | null;
  at?: Date | null;
  /** Exact pickup from the passenger's GPS (must be near the pickup place). */
  pickupPoint?: { lat: number; lng: number } | null;
};

export type QuoteResult = FareQuote & {
  cityId: string;
  km: number;
  minutes: number;
  breakMinutes: number;
  destinations: number;
};

export async function quoteTrip(req: QuoteRequest): Promise<QuoteResult> {
  if (req.placeIds.length < 2) throw new Error("Choose pickup and at least one destination.");
  const places = await db.place.findMany({ where: { id: { in: req.placeIds } } });
  const ordered = req.placeIds.map((id) => {
    const p = places.find((x) => x.id === id);
    if (!p) throw new Error("Unknown place.");
    return p;
  });
  const cityId = ordered[0].cityId;
  if (ordered.some((p) => p.cityId !== cityId)) {
    throw new Error("All stops must be in the same city as the pickup.");
  }

  const cfg = await getFareConfig(cityId);
  const traffic = await getTraffic(cityId, req.at ?? new Date());
  let categoryMult = 1;
  if (req.categoryId) {
    const cat = await db.carCategory.findUnique({ where: { id: req.categoryId } });
    if (cat) categoryMult = cat.multiplier;
  }

  const coords = ordered.map((p) => ({ lat: p.lat, lng: p.lng }));
  if (req.pickupPoint && haversineKm(req.pickupPoint, coords[0]) <= 25) coords[0] = req.pickupPoint;
  const km = Math.round(pathKm(coords) * cfg.roadFactor * 10) / 10;
  const breakMinutes = req.breaks.slice(1, -1).reduce((a, b) => a + (b || 0), 0);
  const destinations = ordered.length - 1;
  const minutes = Math.round((km / Math.max(5, cfg.avgSpeed)) * 60 * traffic.mult) + breakMinutes;

  const fare = computeFare(ratesOf(cfg), {
    km,
    destinations,
    breakMinutes,
    categoryMult,
    trafficMult: traffic.mult,
    trafficLabel: traffic.label,
  });
  return { ...fare, cityId, km, minutes, breakMinutes, destinations };
}

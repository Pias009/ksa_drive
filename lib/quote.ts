import "server-only";
import { db } from "@/lib/db";
import { computeFare, computeHourly, type FareQuote } from "@/lib/fare";
import { pathKm } from "@/lib/geo";
import { getFareConfig, getSettings, getTraffic, ratesOf } from "@/lib/settings";

export type QuoteRequest = {
  placeIds: string[]; // pickup, ...destinations in order
  breaks: number[]; // break minutes at each destination except the last (same length as placeIds; [0] ignored)
  categoryId?: string | null;
  at?: Date | null;
  /** Exact pickup from the passenger's GPS (must be near the pickup place). */
  pickupPoint?: { lat: number; lng: number } | null;
  /** Hourly chauffeur: hours booked (then only the pickup place is needed). */
  hours?: number | null;
};

export type QuoteResult = FareQuote & {
  cityId: string;
  km: number;
  minutes: number;
  breakMinutes: number;
  destinations: number;
  /** Hourly chauffeur only. */
  hours?: number;
  ratePerHour?: number;
};

export async function quoteTrip(req: QuoteRequest): Promise<QuoteResult> {
  if (req.hours) return quoteHourly(req, req.hours);
  if (req.placeIds.length < 2) throw new Error("Choose pickup and at least one destination.");
  const places = await db.place.findMany({ where: { id: { in: req.placeIds } } });
  const ordered = req.placeIds.map((id) => {
    const p = places.find((x) => x.id === id);
    if (!p) throw new Error("Unknown place.");
    return p;
  });
  // Intercity trips are allowed; fares and traffic follow the pickup city.
  const cityId = ordered[0].cityId;

  const cfg = await getFareConfig(cityId);
  const traffic = await getTraffic(cityId, req.at ?? new Date());
  let categoryMult = 1;
  if (req.categoryId) {
    const cat = await db.carCategory.findUnique({ where: { id: req.categoryId } });
    if (cat) categoryMult = cat.multiplier;
  }

  const coords = ordered.map((p) => ({ lat: p.lat, lng: p.lng }));
  // an exact pin is priced from where it is, however far it is from the place that labels it
  if (req.pickupPoint) coords[0] = req.pickupPoint;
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

/** Hourly chauffeur: the car and driver are booked for a number of hours from one pickup place; no route to price. */
async function quoteHourly(req: QuoteRequest, hours: number): Promise<QuoteResult> {
  if (req.placeIds.length < 1) throw new Error("Choose a pickup place.");
  const s = await getSettings();
  if (!Number.isInteger(hours) || hours < s.hourlyMinHours || hours > s.hourlyMaxHours) {
    throw new Error(`Hourly bookings are ${s.hourlyMinHours}–${s.hourlyMaxHours} hours.`);
  }
  const pickup = await db.place.findUnique({ where: { id: req.placeIds[0] } });
  if (!pickup) throw new Error("Unknown place.");
  const cfg = await getFareConfig(pickup.cityId);
  let categoryMult = 1;
  if (req.categoryId) {
    const cat = await db.carCategory.findUnique({ where: { id: req.categoryId } });
    if (cat) categoryMult = cat.multiplier;
  }
  const fare = computeHourly(ratesOf(cfg), { hours, ratePerHour: s.hourlyRate, categoryMult });
  return { ...fare, cityId: pickup.cityId, km: 0, minutes: hours * 60, breakMinutes: 0, destinations: 0, hours, ratePerHour: s.hourlyRate };
}

import "server-only";
import { db } from "@/lib/db";
import { computeHourly, computeInCity, computeIntercity, type FareQuote } from "@/lib/fare";
import { pathKm } from "@/lib/geo";
import { getCategoryRates, getFareConfig, getIntercityRates, getSettings, getTraffic, ratesOf } from "@/lib/settings";
import { assertServed } from "@/lib/zones";

export type QuoteRequest = {
  placeIds: string[]; // pickup, ...destinations in order
  breaks: number[]; // break minutes at each destination except the last (same length as placeIds; [0] ignored)
  categoryId?: string | null;
  at?: Date | null;
  /** Exact pickup from the passenger's GPS (must be near the pickup place). */
  pickupPoint?: { lat: number; lng: number } | null;
  /** Exact drop-off the passenger pinned (replaces the last place's point). */
  dropPoint?: { lat: number; lng: number } | null;
  /** Hourly chauffeur: hours booked (then only the pickup place is needed). */
  hours?: number | null;
};

/** Price of the same trip in each car type, for the car cards. */
export type CategoryOption = { categoryId: string; recommended: number; min: number; max: number };

export type QuoteResult = FareQuote & {
  cityId: string;
  km: number;
  minutes: number;
  breakMinutes: number;
  destinations: number;
  /** true when the stops are in more than one city */
  intercity?: boolean;
  /** the same trip priced in every enabled car type */
  options?: CategoryOption[];
  /** Hourly chauffeur only. */
  hours?: number;
  ratePerHour?: number;
};

async function enabledCategories() {
  return db.carCategory.findMany({ where: { enabled: true }, orderBy: { sort: "asc" } });
}

export async function quoteTrip(req: QuoteRequest): Promise<QuoteResult> {
  if (req.hours) return quoteHourly(req, req.hours);
  if (req.placeIds.length < 2) throw new Error("Choose pickup and at least one destination.");
  const places = await db.place.findMany({ where: { id: { in: req.placeIds } } });
  const ordered = req.placeIds.map((id) => {
    const p = places.find((x) => x.id === id);
    if (!p) throw new Error("Unknown place.");
    return p;
  });
  // Settings and traffic follow the pickup city.
  const cityId = ordered[0].cityId;
  const intercity = new Set(ordered.map((p) => p.cityId)).size > 1;

  const coords = ordered.map((p) => ({ lat: p.lat, lng: p.lng }));
  // an exact pin is priced from where it is, however far it is from the place that labels it
  if (req.pickupPoint) coords[0] = req.pickupPoint;
  if (req.dropPoint) coords[coords.length - 1] = req.dropPoint;
  // only inside active service zones (pickup pin, every stop, drop-off)
  await assertServed(ordered.map((p, i) => ({ ...coords[i], cityId: p.cityId, name: i === 0 && req.pickupPoint ? "Your pickup pin" : i === ordered.length - 1 && req.dropPoint ? "Your drop-off pin" : p.nameEn })));

  const cfg = await getFareConfig(cityId);
  const general = ratesOf(cfg);
  const cats = await enabledCategories();
  const chosen = cats.find((c) => c.id === req.categoryId) ?? cats[0] ?? null;

  const km = Math.round(pathKm(coords) * cfg.roadFactor * 10) / 10;
  const breakMinutes = req.breaks.slice(1, -1).reduce((a, b) => a + (b || 0), 0);
  const destinations = ordered.length - 1;
  const driveMin = (km / Math.max(5, cfg.avgSpeed)) * 60;

  if (intercity) {
    const ic = await getIntercityRates();
    const { bookingFeeIntercity: bookingFee } = await getSettings();
    const price = (mult: number) => computeIntercity(general, ic, { km, destinations, breakMinutes, categoryMult: mult, bookingFee });
    const fare = price(chosen?.multiplier ?? 1);
    const options = cats.map((c) => ({ categoryId: c.id, ...pick(price(c.multiplier)) }));
    return { ...fare, cityId, km, minutes: Math.round(driveMin) + breakMinutes, breakMinutes, destinations, intercity, options };
  }

  const traffic = await getTraffic(cityId, req.at ?? new Date());
  const trafficDelayMin = Math.round(driveMin * Math.max(0, traffic.mult - 1));
  const rates = await getCategoryRates(cityId);
  const { bookingFeeInCity: bookingFee } = await getSettings();
  const price = (catId: string | undefined) => {
    const r = (catId && rates.get(catId)) || rates.values().next().value;
    if (!r) throw new Error("No car types are available right now.");
    return computeInCity(general, r, { km, destinations, breakMinutes, trafficDelayMin, trafficMult: traffic.mult, trafficLabel: traffic.label, bookingFee });
  };
  const fare = price(chosen?.id);
  const options = cats.map((c) => ({ categoryId: c.id, ...pick(price(c.id)) }));
  const minutes = Math.round(driveMin) + trafficDelayMin + breakMinutes;
  return { ...fare, cityId, km, minutes, breakMinutes, destinations, intercity, options };
}

const pick = (q: FareQuote) => ({ recommended: q.recommended, min: q.min, max: q.max });

/** Hourly chauffeur: the car and driver are booked for a number of hours from one pickup place; no route to price. */
async function quoteHourly(req: QuoteRequest, hours: number): Promise<QuoteResult> {
  if (req.placeIds.length < 1) throw new Error("Choose a pickup place.");
  const s = await getSettings();
  if (!Number.isInteger(hours) || hours < s.hourlyMinHours || hours > s.hourlyMaxHours) {
    throw new Error(`Hourly bookings are ${s.hourlyMinHours}–${s.hourlyMaxHours} hours.`);
  }
  const pickup = await db.place.findUnique({ where: { id: req.placeIds[0] } });
  if (!pickup) throw new Error("Unknown place.");
  await assertServed([{ ...(req.pickupPoint ?? { lat: pickup.lat, lng: pickup.lng }), cityId: pickup.cityId, name: req.pickupPoint ? "Your pickup pin" : pickup.nameEn }]);
  const cfg = await getFareConfig(pickup.cityId);
  const cats = await enabledCategories();
  const chosen = cats.find((c) => c.id === req.categoryId) ?? cats[0] ?? null;
  const price = (mult: number) => computeHourly(ratesOf(cfg), { hours, ratePerHour: s.hourlyRate, categoryMult: mult, minCharge: s.hourlyMinCharge, bookingFee: s.bookingFeeHourly });
  const fare = price(chosen?.multiplier ?? 1);
  const options = cats.map((c) => ({ categoryId: c.id, ...pick(price(c.multiplier)) }));
  return { ...fare, cityId: pickup.cityId, km: 0, minutes: hours * 60, breakMinutes: 0, destinations: 0, hours, ratePerHour: s.hourlyRate, options };
}

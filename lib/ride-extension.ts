import "server-only";
import { db } from "@/lib/db";
import { VAT_RATE } from "@/lib/fare";
import { meterQuote } from "@/lib/meter";
import { quoteTrip } from "@/lib/quote";
import { getCategoryRates, getFareConfig, getIntercityRates, getSettings } from "@/lib/settings";

/** What the passenger asks for while the trip is on. */
export type ExtensionInput = { kind: "HOURS"; hours: number } | { kind: "STOP"; placeId: string } | { kind: "WAIT"; minutes: number };

export const WAIT_OPTIONS = [15, 30, 45, 60] as const;

type RideForPricing = {
  id: string;
  tripType: string;
  fareBreakdown: string;
  cityId: string;
  categoryId: string | null;
  minutes: number;
  pickupLat: number | null;
  pickupLng: number | null;
  dropLat: number | null;
  dropLng: number | null;
};

/** Waiting rate per minute: city to city uses the intercity rate, otherwise the car type's in-city rate (Fares & traffic). */
export async function waitRatePerMin(ride: { id: string; cityId: string; categoryId: string | null }) {
  const stops = await db.rideStop.findMany({ where: { rideId: ride.id }, select: { place: { select: { cityId: true } } } });
  if (new Set(stops.map((x) => x.place.cityId)).size > 1) return (await getIntercityRates()).waitPerMin;
  if (!ride.categoryId) return 0;
  return (await getCategoryRates(ride.cityId)).get(ride.categoryId)?.waitPerMin ?? 0;
}

export type ExtensionPrice = { amount: number; minutes: number; km: number; hours: number; placeId: string | null; /** the extra kilometres are not in `amount`: the meter counts them */ metered?: boolean };

/**
 * Price an extension with the same rates the booking used:
 * - HOURS (hourly bookings): hourly rate × extra hours × car type multiplier, then VAT.
 * - STOP: the trip priced again with the extra stop before the drop-off; the difference is the charge. On a metered trip
 *   only the charge per stop: the kilometres to it are on the meter.
 * - WAIT: extra minutes × the waiting rate (same as the waiting charge at pickup).
 */
export async function priceExtension(ride: RideForPricing, input: ExtensionInput): Promise<ExtensionPrice> {
  const s = await getSettings();
  const hourly = ride.tripType === "HOURLY";

  if (input.kind === "HOURS") {
    if (!hourly) throw new Error("Extra hours are for hourly bookings. Add a stop or waiting time instead.");
    const booked = Math.round(ride.minutes / 60);
    if (!Number.isInteger(input.hours) || input.hours < 1) throw new Error("Choose how many hours to add.");
    if (booked + input.hours > s.hourlyMaxHours) throw new Error(`Hourly bookings are up to ${s.hourlyMaxHours} hours in total.`);
    const cat = ride.categoryId ? await db.carCategory.findUnique({ where: { id: ride.categoryId }, select: { multiplier: true } }) : null;
    const cfg = await getFareConfig(ride.cityId);
    const beforeVat = input.hours * s.hourlyRate * (cat?.multiplier ?? 1);
    const amount = Math.round(beforeVat * (cfg.vatOn ? 1 + VAT_RATE : 1));
    return { amount, minutes: input.hours * 60, km: 0, hours: input.hours, placeId: null };
  }

  if (hourly) throw new Error("For an hourly booking, add hours instead.");

  if (input.kind === "WAIT") {
    if (!WAIT_OPTIONS.includes(input.minutes as (typeof WAIT_OPTIONS)[number])) throw new Error("Choose 15, 30, 45 or 60 minutes.");
    const perMin = await waitRatePerMin(ride);
    return { amount: Math.round(input.minutes * perMin * 100) / 100, minutes: input.minutes, km: 0, hours: 0, placeId: null };
  }

  // STOP: same route, one more stop just before the drop-off
  const stops = await db.rideStop.findMany({ where: { rideId: ride.id }, orderBy: { order: "asc" } });
  if (stops.length < 2) throw new Error("This trip has no drop-off to add a stop before.");
  if (stops.length - 1 >= s.maxDestinations) throw new Error(`A trip can have up to ${s.maxDestinations} destinations.`);
  if (input.placeId === stops[stops.length - 1].placeId || input.placeId === stops[stops.length - 2].placeId) throw new Error("Choose a different place from the stop next to it.");
  const base = {
    categoryId: ride.categoryId,
    at: new Date(),
    pickupPoint: ride.pickupLat != null && ride.pickupLng != null ? { lat: ride.pickupLat, lng: ride.pickupLng } : null,
    dropPoint: ride.dropLat != null && ride.dropLng != null ? { lat: ride.dropLat, lng: ride.dropLng } : null,
  };
  const ids = stops.map((x) => x.placeId);
  const breaks = stops.map((x) => x.breakMinutes);
  const before = await quoteTrip({ ...base, placeIds: ids, breaks });
  const after = await quoteTrip({ ...base, placeIds: [...ids.slice(0, -1), input.placeId, ids.at(-1)!], breaks: [...breaks.slice(0, -1), 0, breaks.at(-1)!] });
  const q = meterQuote(ride);
  return {
    amount: q ? Math.round(q.meter.perStop * q.categoryMult * (q.vat ? 1 + VAT_RATE : 1)) : Math.max(0, Math.round(after.recommended - before.recommended)),
    metered: Boolean(q),
    minutes: Math.max(0, after.minutes - before.minutes),
    km: Math.max(0, Math.round((after.km - before.km) * 10) / 10),
    hours: 0,
    placeId: input.placeId,
  };
}

/** Short label for screens, notifications and the receipt. */
export function extensionLabel(e: { kind: string; hours: number; minutes: number; place?: { nameEn: string } | null }) {
  if (e.kind === "HOURS") return `+${e.hours} hour${e.hours > 1 ? "s" : ""}`;
  if (e.kind === "WAIT") return `+${e.minutes} min waiting`;
  return `Extra stop${e.place ? `: ${e.place.nameEn}` : ""}`;
}

/* ---------- Overtime: the trip runs past its booked time ---------- */

type RideForOvertime = {
  id: string;
  tripType: string;
  cityId: string;
  categoryId: string | null;
  minutes: number; // booked time: hourly hours / trip estimate, plus accepted extensions
  startedAt: Date | null;
  passengerDoneAt: Date | null;
};

/** Unrounded per-minute overtime rate: hourly = hourly rate ÷ 60 × car type (+ VAT); other trips = the waiting rate. */
export async function overtimeRatePerMin(ride: RideForOvertime) {
  if (ride.tripType !== "HOURLY") return waitRatePerMin(ride);
  const s = await getSettings();
  const cat = ride.categoryId ? await db.carCategory.findUnique({ where: { id: ride.categoryId }, select: { multiplier: true } }) : null;
  const cfg = await getFareConfig(ride.cityId);
  return ((s.hourlyRate * (cat?.multiplier ?? 1)) / 60) * (cfg.vatOn ? 1 + VAT_RATE : 1);
}

export type Overtime = {
  bookedEndAt: Date;
  graceMin: number;
  perMin: number;
  /** minutes past the booked end (until the passenger confirmed, the trip ended, or now) */
  overMin: number;
  chargedMin: number;
  charge: number;
  /** overtime is billed per started block of this many minutes (1 = by the minute) */
  stepMin: number;
  stepCharge: number;
  stoppedAt: Date | null;
};

/** Overtime of a started trip, counted until the passenger's "Trip finished", else `until` (trip end or now). */
export async function overtimeOf(ride: RideForOvertime, until: Date): Promise<Overtime | null> {
  if (!ride.startedAt) return null;
  const s = await getSettings();
  const bookedEndAt = new Date(ride.startedAt.getTime() + ride.minutes * 60_000);
  const stop = ride.passengerDoneAt && ride.passengerDoneAt < until ? ride.passengerDoneAt : until;
  const overMin = Math.max(0, Math.floor((stop.getTime() - bookedEndAt.getTime()) / 60_000));
  // hourly bookings pay for every started block after the free minutes
  const stepMin = ride.tripType === "HOURLY" ? Math.max(1, Math.round(s.hourlyOvertimeStepMin)) : 1;
  const chargedMin = Math.ceil(Math.max(0, overMin - s.overtimeGraceMin) / stepMin) * stepMin;
  const rate = await overtimeRatePerMin(ride);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return { bookedEndAt, graceMin: s.overtimeGraceMin, perMin: r2(rate), overMin, chargedMin, charge: r2(chargedMin * rate), stepMin, stepCharge: r2(stepMin * rate), stoppedAt: ride.passengerDoneAt };
}

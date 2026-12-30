import { NO_EXTRA, NO_EXTRA_PATH, type ExtraDistance, type ExtraFix } from "@/lib/extra-distance";
import { tieredKmCost, VAT_RATE, type FareQuote } from "@/lib/fare";
import { haversineKm } from "@/lib/geo";

// The taxi meter. The price shown when booking is an estimate for the planned kilometres; the passenger pays the same
// booking rules for the kilometres the car really drove (the chauffeur's GPS, from "Start" to "End"). Getting out early
// costs less, driving further costs more, and the minimum fare + booking fee is always paid. Hourly bookings are paid
// by time and have no meter, nor have trips booked before the meter existed (their quote has no `meter`).

/** What is kept on the ride between two positions. */
export type MeterState = { meterM: number | null; meterLat: number | null; meterLng: number | null; meterAt: Date | null };

/** A rougher position than this says too little to charge for. */
const MAX_ACCURACY_M = 50;
/** A standing car's position wanders by a few metres: smaller moves are not counted (yet). */
const MIN_STEP_M = 15;
/** Faster than any car (250 km/h): a wrong position. */
const MAX_SPEED_MPS = 70;
/** No position for this far (tunnel, phone off): roads are longer than the straight line between the two ends. */
const GAP_M = 1000;
const GAP_ROAD_FACTOR = 1.3;

/** The next meter state after a position, or null when nothing is counted. */
export function trackMeter(s: MeterState, fix: ExtraFix): MeterState | null {
  if (s.meterLat == null || s.meterLng == null || !s.meterAt) return null; // not started
  if (fix.accuracy != null && fix.accuracy > MAX_ACCURACY_M) return null;
  const step = haversineKm({ lat: s.meterLat, lng: s.meterLng }, fix) * 1000;
  if (step < Math.max(MIN_STEP_M, fix.accuracy ?? 0)) return null;
  const sec = (fix.at.getTime() - s.meterAt.getTime()) / 1000;
  if (step > Math.max(1, sec) * MAX_SPEED_MPS) return null;
  return { meterM: (s.meterM ?? 0) + step * (step > GAP_M ? GAP_ROAD_FACTOR : 1), meterLat: fix.lat, meterLng: fix.lng, meterAt: fix.at };
}

/** The booking's saved quote. */
export type MeterQuote = Pick<FareQuote, "base" | "stopCost" | "breakCost" | "trafficCost" | "categoryMult" | "bookingFee" | "vat"> & {
  meter: NonNullable<FareQuote["meter"]>;
  km: number;
  destinations: number;
};

/** The quote of a booking that is paid by the kilometre, or null (hourly, or booked before the meter). */
export function meterQuote(ride: { tripType: string; fareBreakdown: string }): MeterQuote | null {
  if (ride.tripType === "HOURLY") return null;
  const q = JSON.parse(ride.fareBreakdown || "{}") as Partial<MeterQuote>;
  return q.meter && q.km != null ? (q as MeterQuote) : null;
}

type Missed = { stops: number; breakMin: number };
const NONE: Missed = { stops: 0, breakMin: 0 };
const vatOf = (q: MeterQuote) => (q.vat ? 1 + VAT_RATE : 1);

/** The booking rules for `km` kilometres, without the stops the car never got to. Not rounded. */
function ruleFare(q: MeterQuote, km: number, missed: Missed) {
  const distance = q.meter.tiers ? tieredKmCost(km, q.meter.tiers) : km * q.meter.perKm;
  // the peak-traffic minutes were estimated for the whole route
  const traffic = (q.trafficCost ?? 0) * (q.km > 0 ? km / q.km : 1);
  const stops = Math.max(0, q.stopCost - missed.stops * q.meter.perStop);
  const breaks = Math.max(0, q.breakCost - missed.breakMin * q.meter.waitPerMin);
  const service = Math.max(q.meter.minFare, (q.base + distance + stops + breaks + traffic) * q.categoryMult);
  return (service + (q.bookingFee ?? 0)) * vatOf(q);
}

/**
 * The fare for `km` kilometres. When the agreed price isn't the calculated one (a passenger's offer, a price set by the
 * team) the kilometres are cheaper or dearer in the same proportion; the booking fee stays as it is.
 */
export function meterFare(q: MeterQuote, km: number, agreed: number, missed: Missed = NONE) {
  const fee = (q.bookingFee ?? 0) * vatOf(q);
  const booked = ruleFare(q, q.km, NONE);
  // the quote is rounded to whole riyals: that is not another price
  const ratio = Math.abs(agreed - booked) < 1 || booked <= fee ? 1 : Math.max(0, agreed - fee) / (booked - fee);
  const floor = Math.min(agreed, (q.meter.minFare + (q.bookingFee ?? 0)) * vatOf(q));
  return Math.max(floor, fee + (ruleFare(q, km, missed) - fee) * ratio);
}

export type Metered = {
  /** driven, and planned when booking */
  km: number;
  bookedKm: number;
  /** false: the position was lost at the end of the trip, so the fare is not below the agreed one */
  gps: boolean;
  /** SAR for the kilometres, `extra` included */
  fare: number;
  /** the part of `fare` up to the drop-off, and past it */
  tripFare: number;
  extra: ExtraDistance | null;
};

type MeteredRide = {
  tripType: string;
  fareBreakdown: string;
  finalFare: number | null;
  offeredFare: number;
  meterM: number | null;
  meterAt: Date | null;
  extraM: number | null;
  stops: { type: string; reachedAt: Date | null; breakMinutes: number }[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** What the kilometres of a started trip cost so far, or null when this trip isn't paid by the kilometre. `stops` in order. */
export function meterOfRide(ride: MeteredRide, gps = true): Metered | null {
  const q = meterQuote(ride);
  if (!q || !ride.meterAt) return null;
  const agreed = ride.finalFare ?? ride.offeredFare;
  const km = (ride.meterM ?? 0) / 1000;
  // stops added during the trip come after the booked ones and are paid as an extension
  const open = gps ? ride.stops.filter((s) => s.type === "STOP").slice(0, Math.max(0, q.destinations - 1)).filter((s) => !s.reachedAt) : [];
  const missed = { stops: open.length, breakMin: open.reduce((a, s) => a + s.breakMinutes, 0) };
  const full = meterFare(q, km, agreed, missed);
  const fare = Math.round(gps ? full : Math.max(agreed, full));
  const extraKm = Math.min(km, (ride.extraM ?? 0) / 1000);
  let extra: ExtraDistance | null = null;
  if (extraKm > 0) {
    const cost = full - meterFare(q, km - extraKm, agreed, missed);
    extra = { meters: Math.round(extraKm * 1000), perKm: r2(cost / extraKm), charge: r2(Math.min(fare, cost)) };
  }
  return { km: Math.round(km * 10) / 10, bookedKm: q.km, gps, fare, tripFare: r2(fare - (extra?.charge ?? 0)), extra };
}

/** Longest silence of the phone at the end of a trip for its distance to be trusted. */
const LOST_AFTER_MS = 3 * 60_000;
const LOST_M = 500;

/** Whether the meter saw the end of the trip: the phone reported until `end`, close to the last counted position. */
export function meterSawEnd(ride: MeterState, car: { lat: number | null; lng: number | null; locAt: Date | null } | null, end: Date) {
  if (ride.meterLat == null || ride.meterLng == null || car?.lat == null || car.lng == null || !car.locAt) return false;
  // the passenger's "Trip finished" stops the meter; where the car went after it doesn't matter
  const near = haversineKm({ lat: ride.meterLat, lng: ride.meterLng }, { lat: car.lat, lng: car.lng }) * 1000 <= LOST_M;
  return end.getTime() - car.locAt.getTime() <= LOST_AFTER_MS && (near || (ride.meterAt != null && end.getTime() - ride.meterAt.getTime() <= LOST_AFTER_MS));
}

/** Written when the trip starts: the meter at zero where the car is. */
export const meterStart = (at: { lat: number; lng: number }, now: Date) => ({ meterM: 0, meterLat: at.lat, meterLng: at.lng, meterAt: now, drivenPath: [at.lat, at.lng], drivenRoad: [] as number[], drivenRoadN: 0, ...NO_EXTRA, ...NO_EXTRA_PATH });

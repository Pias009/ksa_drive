import { VAT_RATE } from "@/lib/fare";
import { haversineKm, type LatLng } from "@/lib/geo";

// Driving on after the drop-off. The chauffeur's phone reports its position during the trip; once the car has been at
// the drop-off and leaves it again, every metre from the drop-off is counted and charged at the trip's own price per metre.

/** What is kept on the ride between two positions. */
export type ExtraState = { dropReachedAt: Date | null; extraM: number | null; extraLat: number | null; extraLng: number | null; extraAt: Date | null };
export type ExtraFix = LatLng & { accuracy: number | null; at: Date };

export const NO_EXTRA: ExtraState = { dropReachedAt: null, extraM: null, extraLat: null, extraLng: null, extraAt: null };

/** A rougher position than this says too little to charge for. */
const MAX_ACCURACY_M = 50;
/** A standing car's position wanders by a few metres: smaller moves are not counted. */
const MIN_STEP_M = 15;
/** Faster than any car (250 km/h): a wrong position. */
const MAX_SPEED_MPS = 70;
/** Below this, GPS error alone could look like leaving the drop-off. */
const MIN_FREE_M = 100;

/**
 * The next state after a position, or null when nothing changes.
 * Within `freeM` of the drop-off nothing is charged (parking, another gate). Coming back to it clears the count, so a
 * U-turn or a wrong turn next to the drop-off costs the passenger nothing.
 */
export function trackExtra(s: ExtraState, fix: ExtraFix, drop: LatLng, freeM: number): ExtraState | null {
  if (fix.accuracy != null && fix.accuracy > MAX_ACCURACY_M) return null;
  if (haversineKm(fix, drop) * 1000 <= Math.max(MIN_FREE_M, freeM)) {
    if (s.dropReachedAt && !s.extraM) return null;
    return { ...NO_EXTRA, dropReachedAt: s.dropReachedAt ?? fix.at };
  }
  if (!s.dropReachedAt) return null; // still on the way
  const from = s.extraLat != null && s.extraLng != null ? { lat: s.extraLat, lng: s.extraLng } : drop;
  const step = haversineKm(from, fix) * 1000;
  if (step < MIN_STEP_M) return null;
  const sec = (fix.at.getTime() - (s.extraAt ?? s.dropReachedAt).getTime()) / 1000;
  if (step > Math.max(1, sec) * MAX_SPEED_MPS) return null;
  return { dropReachedAt: s.dropReachedAt, extraM: (s.extraM ?? 0) + step, extraLat: fix.lat, extraLng: fix.lng, extraAt: fix.at };
}

export type ExtraDistance = { meters: number; perKm: number; charge: number };

/** The charge: metres driven × (trip fee ÷ trip metres). `fee` and `km` both include stops added during the trip. */
export function extraCharge(extraM: number | null, fee: number, km: number): ExtraDistance | null {
  const meters = Math.round(extraM ?? 0);
  if (meters <= 0 || !(km > 0) || !(fee > 0)) return null;
  return { meters, perKm: Math.round((fee / km) * 100) / 100, charge: Math.round((meters * fee * 100) / (km * 1000)) / 100 };
}

/** The charge of a ride, priced with its real road distance (or the estimate when that isn't known): added stops made the trip longer, so their amount belongs to its price per metre. */
export function extraOfRide(
  ride: { tripType: string; extraM: number | null; km: number; roadKm: number | null; finalFare: number | null; offeredFare: number; fareBreakdown?: string },
  extensions: { kind: string; status: string; amount: number }[],
) {
  if (ride.tripType === "HOURLY") return null; // paid by time, there is no drop-off
  const added = extensions.filter((e) => e.kind === "STOP" && e.status === "ACCEPTED").reduce((a, e) => a + e.amount, 0);
  // the flat booking fee doesn't buy distance, so it is left out of the price per metre
  const q = JSON.parse(ride.fareBreakdown || "{}") as { bookingFee?: number; vat?: number };
  const bookingFee = (q.bookingFee ?? 0) * (q.vat ? 1 + VAT_RATE : 1);
  return extraCharge(ride.extraM, (ride.finalFare ?? ride.offeredFare) - bookingFee + added, ride.roadKm ?? ride.km);
}

/** "640 m" / "2.35 km" */
export const metresText = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(2)} km`);
